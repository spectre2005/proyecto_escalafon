<?php

namespace App\Console\Commands;

use App\Support\Plataforma\Respaldos\ObjetivosRespaldo;
use App\Support\Plataforma\Respaldos\RespaldoProgramado;
use Illuminate\Console\Command;
use Throwable;

/**
 * Respaldo de todas las bases y carpetas del plan (ObjetivosRespaldo), desde la aplicación. Lo programa
 * routes/console.php (contenedor «scheduler») cada día; también se puede ejecutar a mano:
 *   docker compose --env-file .env.produccion -f docker-compose.produccion.yml exec scheduler php artisan respaldo:ejecutar
 * Después borra los respaldos de más de RESPALDO_DIAS días (salvo los protegidos). Termina con error si algo falló.
 */
class EjecutarRespaldo extends Command
{
    protected $signature = 'respaldo:ejecutar';

    protected $description = 'Respalda la plataforma y cada institución (base y archivos) y registra el resultado en el panel';

    public function handle(): int
    {
        try {
            $plan = ObjetivosRespaldo::listar();
        } catch (Throwable $error) {
            $this->error('No se pudo obtener el plan de respaldo: '.$error->getMessage());

            return self::FAILURE;
        }
        foreach ($plan['omitidos'] as $objetivo) {
            $this->error("Se omite «{$objetivo}»: su base o su carpeta no tienen un nombre válido.");
        }

        $respaldo = RespaldoProgramado::desdeConfiguracion();
        try {
            $resultado = $respaldo->respaldar($plan['objetivos']);
        } catch (Throwable $error) {
            $this->error('El respaldo no se pudo hacer: '.$error->getMessage());

            return self::FAILURE;
        }
        foreach ($resultado['lineas'] as $linea) {
            $this->line($linea);
        }
        foreach ($respaldo->limpiar((int) config('respaldo.dias')) as $antiguo) {
            $this->line("Borrado el respaldo antiguo {$antiguo}.");
        }
        $this->info('Respaldo en '.config('respaldo.carpeta').'/'.$resultado['carpeta']);
        if ($resultado['fallos'] > 0) {
            $this->error("{$resultado['fallos']} problema(s) en el respaldo: revisa el panel de plataforma.");

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
