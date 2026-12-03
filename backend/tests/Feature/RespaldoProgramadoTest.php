<?php

namespace Tests\Feature;

use App\Models\Plataforma\AuditoriaPlataforma;
use App\Models\Plataforma\Institucion;
use App\Models\Plataforma\Respaldo;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Process\PendingProcess;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Symfony\Component\Console\Output\BufferedOutput;
use Tests\Concerns\UsaPlataforma;
use Tests\TestCase;

/**
 * Respaldo programado (respaldo:ejecutar, respaldo:verificar): formato compatible con restaurar.sh, registro en el
 * panel, base temporal de la verificación y limpieza. pg_dump, pg_restore, psql y tar van simulados (Process::fake):
 * ninguna prueba toca PostgreSQL ni archivos reales; todo pasa en una carpeta temporal.
 */
class RespaldoProgramadoTest extends TestCase
{
    use RefreshDatabase;
    use UsaPlataforma;

    private string $temporal;

    /** @var list<list<string>> */
    private array $comandos = [];

    /** @var array<string, string> */
    private array $entorno = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->temporal = sys_get_temp_dir().'/respaldo-programado-'.uniqid();
        File::ensureDirectoryExists("{$this->temporal}/storage/app/private/instituciones/uno");
        $this->app->useStoragePath("{$this->temporal}/storage");
        config(['respaldo.carpeta' => "{$this->temporal}/respaldos", 'respaldo.dias' => 14,
            'database.connections.plataforma.driver' => 'pgsql', 'database.connections.plataforma.database' => 'escalafon_plataforma',
            'database.connections.pgsql.database' => 'escalafon_uno', 'database.connections.pgsql.host' => 'db',
            'database.connections.pgsql.username' => 'escalafon', 'database.connections.pgsql.password' => 'clave-secreta']);
        $this->institucion(['slug' => 'uno', 'estado' => Institucion::ACTIVA, 'base_datos' => 'escalafon_uno', 'aprovisionada_en' => now()]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->temporal);
        parent::tearDown();
    }

    /** Simula las herramientas: crean el archivo que se les pide, como las reales. $falla: programa que termina en error. */
    private function simular(array $bases = ['escalafon_plataforma', 'escalafon_uno'], ?string $falla = null, string $migraciones = "42\n"): void
    {
        Process::fake(function (PendingProcess $proceso) use ($bases, $falla, $migraciones) {
            $comando = (array) $proceso->command;
            $this->comandos[] = $comando;
            if (str_starts_with($comando[0], 'pg') || in_array($comando[0], ['psql', 'createdb', 'dropdb'], true)) {
                $this->entorno = $proceso->environment;
            }
            if ($comando[0] === $falla) {
                return Process::result('', "{$falla}: error simulado", 1);
            }
            if ($comando[0] === 'pg_dump' || ($comando[0] === 'tar' && $comando[1] === '-czhf')) {
                $archivo = $comando[0] === 'pg_dump' ? $comando[3] : $comando[2];
                File::put($archivo, "contenido de {$comando[0]} ".end($comando));
            }

            return match (true) {
                $comando[0] === 'psql' && $comando[2] === 'postgres' => Process::result(implode("\n", $bases)."\n"),
                $comando[0] === 'psql' => Process::result($migraciones),
                default => Process::result(),
            };
        });
    }

    private function ultimaCarpeta(): string
    {
        return basename(collect(File::directories("{$this->temporal}/respaldos"))->sort()->last());
    }

    public function test_it_backs_up_every_target_in_the_format_that_restaurar_sh_reads(): void
    {
        $this->simular();

        $this->assertSame(0, Artisan::call('respaldo:ejecutar'), Artisan::output());

        $carpeta = $this->ultimaCarpeta();
        $this->assertMatchesRegularExpression(Respaldo::PATRON_CARPETA, $carpeta);
        $uno = "{$this->temporal}/respaldos/{$carpeta}/uno";
        $this->assertFileExists("{$uno}/base.dump");
        $this->assertFileExists("{$uno}/archivos.tar.gz");
        $this->assertFileExists("{$this->temporal}/respaldos/{$carpeta}/plataforma/base.dump");
        $this->assertFileDoesNotExist("{$this->temporal}/respaldos/{$carpeta}/plataforma/archivos.tar.gz", 'La plataforma no tiene archivos.');
        // Mismo formato que «sha256sum ./*»: lo comprueba «sha256sum -c» en restaurar.sh.
        $this->assertSame(hash_file('sha256', "{$uno}/archivos.tar.gz")."  ./archivos.tar.gz\n".hash_file('sha256', "{$uno}/base.dump")."  ./base.dump\n",
            File::get("{$uno}/SHA256SUMS"));
        $this->assertSame('700', substr(sprintf('%o', fileperms("{$this->temporal}/respaldos")), -3));
        $this->assertSame('600', substr(sprintf('%o', fileperms("{$uno}/base.dump")), -3));

        $this->assertContains(['tar', '-czhf', "{$uno}/archivos.tar.gz", '-C', "{$this->temporal}/storage/app/private", 'instituciones/uno'], $this->comandos);
        // La contraseña va por el entorno, nunca en la línea de comandos.
        $this->assertSame('clave-secreta', $this->entorno['PGPASSWORD']);
        $this->assertNotContains('clave-secreta', array_merge(...$this->comandos));

        $registrado = Respaldo::query()->where(['objetivo' => 'uno', 'carpeta' => $carpeta])->sole();
        $this->assertSame([Respaldo::CORRECTO, 'no_configurada', 'escalafon_uno', filesize("{$uno}/base.dump")],
            [$registrado->estado, $registrado->copia_externa, $registrado->base_datos, $registrado->base_bytes]);
        $this->assertSame(2, Respaldo::query()->count());
    }

    public function test_databases_outside_the_plan_are_backed_up_apart(): void
    {
        $this->simular(['escalafon_plataforma', 'escalafon_uno', 'escalafon_vieja']);

        $salida = new BufferedOutput;
        $this->assertSame(0, Artisan::call('respaldo:ejecutar', [], $salida));

        $this->assertFileExists("{$this->temporal}/respaldos/{$this->ultimaCarpeta()}/otras/escalafon_vieja.dump");
        $this->assertStringContainsString('escalafon_vieja no es de ninguna institución', $salida->fetch());
    }

    public function test_a_failed_dump_is_recorded_audited_and_makes_the_command_fail(): void
    {
        $this->simular(falla: 'pg_dump');

        $this->assertSame(1, Artisan::call('respaldo:ejecutar'));

        $registrado = Respaldo::query()->where('objetivo', 'uno')->sole();
        $this->assertSame(Respaldo::FALLIDO, $registrado->estado);
        $this->assertStringContainsString('pg_dump de escalafon_uno falló', (string) $registrado->detalle);
        $this->assertTrue(AuditoriaPlataforma::query()->where('accion', 'respaldo.fallido')->exists());
    }

    public function test_a_missing_database_or_folder_is_a_failure(): void
    {
        File::deleteDirectory("{$this->temporal}/storage/app/private/instituciones/uno");
        $this->simular(['escalafon_plataforma']);

        $this->assertSame(1, Artisan::call('respaldo:ejecutar'));

        $detalle = (string) Respaldo::query()->where('objetivo', 'uno')->sole()->detalle;
        $this->assertStringContainsString('la base escalafon_uno no existe en el servidor', $detalle);
        $this->assertStringContainsString('no existe la carpeta instituciones/uno', $detalle);
    }

    public function test_the_check_restores_into_a_temporary_database_and_drops_only_that_one(): void
    {
        $this->simular();
        Artisan::call('respaldo:ejecutar');
        $carpeta = $this->ultimaCarpeta();
        $this->comandos = [];

        $this->assertSame(0, Artisan::call('respaldo:verificar'), Artisan::output());

        $temporal = 'verificacion_uno_'.getmypid();
        $this->assertContains(['createdb', $temporal], $this->comandos);
        $this->assertContains(['dropdb', $temporal], $this->comandos);
        $borradas = array_column(array_filter($this->comandos, fn (array $c): bool => $c[0] === 'dropdb'), 1);
        $this->assertSame(['verificacion_plataforma_'.getmypid(), $temporal], $borradas, 'Solo borra las bases temporales que creó.');
        $this->assertSame('correcta', Respaldo::query()->where(['objetivo' => 'uno', 'carpeta' => $carpeta])->sole()->verificacion);
    }

    public function test_the_check_fails_on_tampered_files_or_an_empty_restore(): void
    {
        $this->simular();
        Artisan::call('respaldo:ejecutar');
        $carpeta = $this->ultimaCarpeta();
        File::append("{$this->temporal}/respaldos/{$carpeta}/uno/base.dump", 'alterado');

        $this->assertSame(1, Artisan::call('respaldo:verificar', ['carpeta' => $carpeta, 'objetivo' => ['uno']]));
        $uno = Respaldo::query()->where(['objetivo' => 'uno', 'carpeta' => $carpeta])->sole();
        $this->assertSame(['fallida', 'las huellas SHA-256 no coinciden'], [$uno->verificacion, $uno->detalle_verificacion]);

        // Sin migraciones en la base restaurada: falla, y la temporal se borra igual.
        $this->simular(migraciones: "0\n");
        $this->assertSame(1, Artisan::call('respaldo:verificar', ['carpeta' => $carpeta, 'objetivo' => ['plataforma']]));
        $this->assertSame('la base restaurada no tiene migraciones',
            Respaldo::query()->where(['objetivo' => 'plataforma', 'carpeta' => $carpeta])->sole()->detalle_verificacion);
        $this->assertSame('dropdb', end($this->comandos)[0]);
    }

    public function test_the_check_never_drops_a_database_it_did_not_create(): void
    {
        $this->simular();
        Artisan::call('respaldo:ejecutar');
        $this->simular(falla: 'createdb');

        $this->assertSame(1, Artisan::call('respaldo:verificar'));

        $this->assertEmpty(array_filter($this->comandos, fn (array $c): bool => in_array($c[0], ['dropdb', 'pg_restore'], true)));
    }

    public function test_cleanup_removes_only_old_unprotected_backup_folders(): void
    {
        $raiz = "{$this->temporal}/respaldos";
        foreach (['20260101-020000', '20260102-020000', 'antes-de-restaurar-20260101-uno'] as $vieja) {
            File::ensureDirectoryExists("{$raiz}/{$vieja}");
            touch("{$raiz}/{$vieja}", time() - 30 * 86400);
        }
        File::put("{$raiz}/20260102-020000/.conservar", 'antes de normalizar');
        $this->simular();

        $this->assertSame(0, Artisan::call('respaldo:ejecutar'));

        $this->assertDirectoryDoesNotExist("{$raiz}/20260101-020000");
        $this->assertDirectoryExists("{$raiz}/20260102-020000", 'Protegido con .conservar.');
        $this->assertDirectoryExists("{$raiz}/antes-de-restaurar-20260101-uno", 'No es una carpeta de respaldo.');
    }

    public function test_it_is_scheduled_only_where_enabled_and_at_lima_time(): void
    {
        $eventos = fn (): array => collect(app(Schedule::class)->events())
            ->filter(fn ($e): bool => str_contains((string) $e->command, 'respaldo:'))->values()->all();
        $this->assertSame([], $eventos(), 'Apagado por defecto (desarrollo y pruebas).');

        config(['respaldo.programado' => true]);
        require base_path('routes/console.php');

        $programados = collect($eventos())->mapWithKeys(fn ($e): array => [trim(strstr((string) $e->command, 'respaldo:')) => [$e->expression, $e->timezone]]);
        $this->assertSame(['0 2 * * *', 'America/Lima'], $programados['respaldo:ejecutar']);
        $this->assertSame(['0 4 * * 0', 'America/Lima'], $programados['respaldo:verificar']);
    }
}
