<?php

namespace App\Console\Commands;

use App\Support\Plataforma\Respaldos\ObjetivosRespaldo;
use Illuminate\Console\Command;
use Throwable;

/**
 * Qué respalda docker/produccion/respaldar.sh, una línea por objetivo, separada por tabuladores:
 *   objetivo  base_datos  archivos
 * La lista sale de ObjetivosRespaldo (la misma que usa respaldo:ejecutar).
 */
class PlanRespaldo extends Command
{
    protected $signature = 'plataforma:respaldo-plan';

    protected $description = 'Lista las bases y carpetas a respaldar (lo usa docker/produccion/respaldar.sh)';

    public function handle(): int
    {
        try {
            $plan = ObjetivosRespaldo::listar();
        } catch (Throwable $error) {
            $this->error('No se pudo leer la base de la plataforma: '.$error->getMessage());

            return self::FAILURE;
        }
        foreach ($plan['omitidos'] as $objetivo) {
            $this->error("Se omite «{$objetivo}»: su base o su carpeta no tienen un nombre válido.");
        }
        foreach ($plan['objetivos'] as [$objetivo, $base, $archivos]) {
            $this->line("{$objetivo}\t{$base}\t{$archivos}");
        }

        return self::SUCCESS;
    }
}
