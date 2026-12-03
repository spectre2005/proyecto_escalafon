<?php

namespace App\Console\Commands;

use App\Support\Plataforma\Respaldos\RespaldoProgramado;
use Illuminate\Console\Command;
use Throwable;

/**
 * Prueba de restauración, que no toca nada real: comprueba las huellas, restaura cada base en una base temporal
 * (creada y borrada por esta misma ejecución), mira que tenga sus migraciones y que el paquete de archivos se lea.
 * El resultado aparece en el panel. Lo programa routes/console.php cada domingo, sobre el último respaldo.
 */
class VerificarRespaldo extends Command
{
    protected $signature = 'respaldo:verificar
        {carpeta? : Carpeta del respaldo (AAAAMMDD-HHMMSS); sin ella, el último}
        {objetivo?* : Objetivos a verificar; sin ellos, todos los de la carpeta}';

    protected $description = 'Prueba de restauración de un respaldo en una base temporal (no toca la base real)';

    public function handle(): int
    {
        try {
            $resultado = RespaldoProgramado::desdeConfiguracion()
                ->verificar($this->argument('carpeta'), array_values((array) $this->argument('objetivo')));
        } catch (Throwable $error) {
            $this->error($error->getMessage());

            return self::FAILURE;
        }
        $this->info("Verificación del respaldo {$resultado['carpeta']}:");
        foreach ($resultado['lineas'] as $linea) {
            $this->line($linea);
        }
        if ($resultado['fallos'] > 0) {
            $this->error("{$resultado['fallos']} objetivo(s) no pasaron la verificación.");

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
