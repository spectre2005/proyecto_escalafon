<?php

namespace App\Support\Plataforma\Respaldos;

use App\Models\Plataforma\Respaldo;
use Illuminate\Contracts\Process\ProcessResult;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use RuntimeException;
use Throwable;

/**
 * Respaldo y prueba de restauración desde la propia aplicación (contenedor «scheduler»), sin controlar Docker: llega a
 * PostgreSQL por la red interna con pg_dump/pg_restore (postgresql-client de la misma versión que el servidor) y a los
 * archivos por el volumen storage. Mismo formato que docker/produccion/respaldar.sh, así restaurar.sh sirve para los
 * dos: RAIZ/AAAAMMDD-HHMMSS/<objetivo>/{base.dump, archivos.tar.gz, SHA256SUMS} y otras/ para las bases del servidor que
 * el plan no cubre. Cada resultado se registra con plataforma:registrar-respaldo (panel y auditoría).
 * La contraseña va en PGPASSWORD, nunca en la línea de comandos. La base temporal de la verificación la crea esta
 * misma ejecución y es la única que borra.
 */
final class RespaldoProgramado
{
    private const PATRON_OBJETIVO = '/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/';

    public function __construct(private readonly string $raiz) {}

    public static function desdeConfiguracion(): self
    {
        return new self(rtrim((string) config('respaldo.carpeta'), '/'));
    }

    /**
     * @param  list<array{0: string, 1: string, 2: string}>  $objetivos  de ObjetivosRespaldo::listar()
     * @return array{carpeta: string, lineas: list<string>, fallos: int}
     */
    public function respaldar(array $objetivos): array
    {
        File::ensureDirectoryExists($this->raiz, 0700);
        @chmod($this->raiz, 0700);
        $carpeta = now(config('respaldo.zona_horaria'))->format('Ymd-His');
        $destino = "{$this->raiz}/{$carpeta}";
        if (file_exists($destino)) {
            throw new RuntimeException("Ya existe la carpeta de respaldo {$carpeta}.");
        }
        File::ensureDirectoryExists($destino, 0700);

        $lineas = [];
        $fallos = 0;
        $basesServidor = $this->basesDelServidor();
        if ($basesServidor === null) {
            $lineas[] = 'Aviso: no se pudo listar las bases del servidor; se intenta igual cada una del plan.';
        }

        $cubiertas = [];
        foreach ($objetivos as [$objetivo, $base, $archivos]) {
            $cubiertas[] = $base;
            $dir = "{$destino}/{$objetivo}";
            File::ensureDirectoryExists($dir, 0700);
            $detalles = [];
            $datos = [];
            if ($basesServidor !== null && ! in_array($base, $basesServidor, true)) {
                $detalles[] = "la base {$base} no existe en el servidor";
            } elseif ($error = $this->volcarBase($base, "{$dir}/base.dump")) {
                $detalles[] = "pg_dump de {$base} falló: {$error}";
            } else {
                $datos = ['--base-bytes' => filesize("{$dir}/base.dump"), '--base-sha256' => hash_file('sha256', "{$dir}/base.dump")];
            }
            if ($archivos !== '-') {
                if ($error = $this->empaquetarArchivos($archivos, "{$dir}/archivos.tar.gz")) {
                    $detalles[] = "archivos: {$error}";
                    File::delete("{$dir}/archivos.tar.gz");
                } else {
                    $datos += ['--archivos-bytes' => filesize("{$dir}/archivos.tar.gz"), '--archivos-sha256' => hash_file('sha256', "{$dir}/archivos.tar.gz")];
                }
            }
            $this->escribirHuellas($dir);
            $estado = $detalles === [] ? Respaldo::CORRECTO : Respaldo::FALLIDO;
            $detalle = mb_substr(implode('; ', $detalles), 0, 500);
            $registrado = $this->registrar(['objetivo' => $objetivo, 'carpeta' => $carpeta, '--estado' => $estado,
                '--base' => $base, '--copia-externa' => 'no_configurada', ...$datos, ...($detalle !== '' ? ['--detalle' => $detalle] : [])]);
            if ($estado !== Respaldo::CORRECTO || ! $registrado) {
                $fallos++;
            }
            $lineas[] = "{$objetivo}: {$estado}".($detalle !== '' ? " ({$detalle})" : '').($registrado ? '' : ' — no se pudo registrar');
        }

        // Bases del servidor que el plan no cubre (p. ej. una institución sin registrar): se respaldan igual, aparte.
        foreach (array_diff($basesServidor ?? [], $cubiertas) as $base) {
            File::ensureDirectoryExists("{$destino}/otras", 0700);
            if ($error = $this->volcarBase($base, "{$destino}/otras/{$base}.dump")) {
                $lineas[] = "Aviso: falló el respaldo de la base {$base} (otras/): {$error}";
                $fallos++;
            } else {
                $lineas[] = "Aviso: la base {$base} no es de ninguna institución; respaldada en otras/.";
            }
        }
        if (is_dir("{$destino}/otras")) {
            $this->escribirHuellas("{$destino}/otras");
        }

        return ['carpeta' => $carpeta, 'lineas' => $lineas, 'fallos' => $fallos];
    }

    /**
     * Prueba de restauración que no toca nada real (como «restaurar.sh verificar»).
     *
     * @param  list<string>  $objetivos  vacío: todos los de la carpeta, salvo otras/
     * @return array{carpeta: string, lineas: list<string>, fallos: int}
     */
    public function verificar(?string $carpeta = null, array $objetivos = []): array
    {
        $carpeta ??= $this->ultimaCarpeta() ?? throw new RuntimeException("No hay respaldos en {$this->raiz}.");
        if (! preg_match(Respaldo::PATRON_CARPETA, $carpeta) || ! is_dir("{$this->raiz}/{$carpeta}")) {
            throw new RuntimeException("No existe el respaldo {$carpeta}.");
        }
        if ($objetivos === []) {
            $objetivos = collect(File::directories("{$this->raiz}/{$carpeta}"))->map(fn (string $d): string => basename($d))
                ->reject(fn (string $o): bool => $o === 'otras')->sort()->values()->all();
        }

        $lineas = [];
        $fallos = 0;
        foreach ($objetivos as $objetivo) {
            if (! preg_match(self::PATRON_OBJETIVO, $objetivo) || ! is_dir("{$this->raiz}/{$carpeta}/{$objetivo}")) {
                $lineas[] = "Objetivo no válido o sin respaldo: {$objetivo}";
                $fallos++;

                continue;
            }
            try {
                $detalle = $this->verificarObjetivo("{$this->raiz}/{$carpeta}/{$objetivo}", $objetivo);
                $resultado = 'correcta';
            } catch (Throwable $error) {
                $detalle = $error->getMessage();
                $resultado = 'fallida';
                $fallos++;
            }
            $detalle = mb_substr($detalle, 0, 500);
            $registrado = $this->registrar(['objetivo' => $objetivo, 'carpeta' => $carpeta, '--verificacion' => $resultado, '--detalle' => $detalle]);
            $lineas[] = "{$objetivo}: {$resultado} ({$detalle})".($registrado ? '' : ' — no se pudo registrar');
        }

        return ['carpeta' => $carpeta, 'lineas' => $lineas, 'fallos' => $fallos];
    }

    /**
     * Borra las carpetas de respaldo (AAAAMMDD-HHMMSS) más antiguas que $dias, salvo las protegidas con .conservar.
     *
     * @return list<string> carpetas borradas
     */
    public function limpiar(int $dias): array
    {
        if (! is_dir($this->raiz)) {
            return [];
        }
        $limite = time() - $dias * 86400;
        $borradas = [];
        foreach (File::directories($this->raiz) as $dir) {
            $nombre = basename($dir);
            if (preg_match(Respaldo::PATRON_CARPETA, $nombre) && ! file_exists("{$dir}/.conservar") && filemtime($dir) < $limite) {
                File::deleteDirectory($dir);
                $borradas[] = $nombre;
            }
        }

        return $borradas;
    }

    public function ultimaCarpeta(): ?string
    {
        if (! is_dir($this->raiz)) {
            return null;
        }

        return collect(File::directories($this->raiz))->map(fn (string $d): string => basename($d))
            ->filter(fn (string $n): bool => (bool) preg_match(Respaldo::PATRON_CARPETA, $n))->sort()->last();
    }

    /** @return string mensaje de éxito; lanza una excepción con el motivo si falla */
    private function verificarObjetivo(string $dir, string $objetivo): string
    {
        $this->comprobarHuellas($dir);
        if (is_file("{$dir}/base.dump")) {
            $temporal = 'verificacion_'.str_replace('-', '_', $objetivo).'_'.getmypid();
            if (! $this->pg(['createdb', $temporal])->successful()) {
                throw new RuntimeException("no se pudo crear la base temporal {$temporal} (¿ya existe?): no se restauró ni se borró nada");
            }
            try {
                if (! $this->pg(['pg_restore', '--no-owner', '-d', $temporal, "{$dir}/base.dump"])->successful()) {
                    throw new RuntimeException('pg_restore terminó con errores');
                }
                $migraciones = $this->pg(['psql', '-d', $temporal, '-Atc', 'select count(*) from migrations']);
                if (! $migraciones->successful() || (int) trim($migraciones->output()) < 1) {
                    throw new RuntimeException('la base restaurada no tiene migraciones');
                }
            } finally {
                if (! $this->pg(['dropdb', $temporal])->successful()) {
                    throw new RuntimeException("no se pudo borrar la base temporal {$temporal}");
                }
            }
        }
        if (is_file("{$dir}/archivos.tar.gz") && ! $this->proceso(['tar', '-tzf', "{$dir}/archivos.tar.gz"])->successful()) {
            throw new RuntimeException('el paquete de archivos está dañado');
        }

        return 'base y archivos restaurables';
    }

    /** @return list<string>|null null si no se pudo consultar */
    private function basesDelServidor(): ?array
    {
        $resultado = $this->pg(['psql', '-d', 'postgres', '-Atc', "select datname from pg_database where not datistemplate and datname <> 'postgres'"]);
        if (! $resultado->successful()) {
            return null;
        }

        return array_values(array_filter(array_map('trim', explode("\n", $resultado->output())), fn (string $b): bool => $b !== ''));
    }

    /** @return string|null motivo del fallo, o null si salió bien */
    private function volcarBase(string $base, string $archivo): ?string
    {
        $resultado = $this->pg(['pg_dump', '-Fc', '-f', $archivo, '-d', $base]);
        if (! $resultado->successful() || ! is_file($archivo)) {
            return $this->ultimaLinea($resultado) ?: 'sin detalle';
        }
        @chmod($archivo, 0600);

        return null;
    }

    /** @return string|null motivo del fallo, o null si salió bien */
    private function empaquetarArchivos(string $carpeta, string $archivo): ?string
    {
        $privado = storage_path('app/private');
        if ($carpeta === '.') {
            $comando = ['tar', '-czhf', $archivo, '-C', $privado, '--exclude=./instituciones', '.'];
        } elseif (! is_dir("{$privado}/{$carpeta}")) {
            return "no existe la carpeta {$carpeta}";
        } else {
            $comando = ['tar', '-czhf', $archivo, '-C', $privado, $carpeta];
        }
        $resultado = $this->proceso($comando);
        if (! $resultado->successful() || ! is_file($archivo)) {
            return $this->ultimaLinea($resultado) ?: 'tar falló';
        }
        @chmod($archivo, 0600);

        return null;
    }

    /** SHA256SUMS con el formato de «sha256sum ./*», para que «sha256sum -c» (restaurar.sh) lo lea. */
    private function escribirHuellas(string $dir): void
    {
        $lineas = collect(File::files($dir))->map(fn ($f): string => $f->getFilename())
            ->reject(fn (string $n): bool => $n === 'SHA256SUMS')->sort()
            ->map(fn (string $n): string => hash_file('sha256', "{$dir}/{$n}")."  ./{$n}\n")->implode('');
        File::put("{$dir}/SHA256SUMS", $lineas);
        @chmod("{$dir}/SHA256SUMS", 0600);
    }

    private function comprobarHuellas(string $dir): void
    {
        if (! is_file("{$dir}/SHA256SUMS")) {
            throw new RuntimeException('sin SHA256SUMS');
        }
        foreach (array_filter(explode("\n", (string) File::get("{$dir}/SHA256SUMS"))) as $linea) {
            if (! preg_match('/^([0-9a-f]{64})  \.\/([A-Za-z0-9._-]+)$/', $linea, $m)
                || ! is_file("{$dir}/{$m[2]}") || ! hash_equals($m[1], hash_file('sha256', "{$dir}/{$m[2]}"))) {
                throw new RuntimeException('las huellas SHA-256 no coinciden');
            }
        }
    }

    /** @param  array<string, mixed>  $parametros */
    private function registrar(array $parametros): bool
    {
        try {
            return Artisan::call('plataforma:registrar-respaldo', $parametros) === 0;
        } catch (Throwable) {
            return false;
        }
    }

    /** @param  list<string>  $comando */
    private function pg(array $comando): ProcessResult
    {
        $conexion = (array) config('database.connections.pgsql');

        return Process::env([
            'PGHOST' => (string) ($conexion['host'] ?? ''), 'PGPORT' => (string) ($conexion['port'] ?? '5432'),
            'PGUSER' => (string) ($conexion['username'] ?? ''), 'PGPASSWORD' => (string) ($conexion['password'] ?? ''),
            'PGSSLMODE' => (string) ($conexion['sslmode'] ?? 'prefer'),
        ])->timeout((int) config('respaldo.tiempo_maximo'))->run($comando);
    }

    /** @param  list<string>  $comando */
    private function proceso(array $comando): ProcessResult
    {
        return Process::timeout((int) config('respaldo.tiempo_maximo'))->run($comando);
    }

    private function ultimaLinea(ProcessResult $resultado): string
    {
        $lineas = array_filter(explode("\n", trim($resultado->errorOutput())));

        return mb_substr((string) end($lineas), 0, 200);
    }
}
