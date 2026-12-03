<?php

namespace App\Support\Plataforma\Respaldos;

use App\Models\Plataforma\Institucion;

/**
 * Qué se respalda, un objetivo por elemento: [objetivo, base_datos, archivos].
 * - plataforma: su base (instituciones, superadministradores, pagos y auditoría); sin archivos («-»).
 * - cada institución aprovisionada (también suspendida): su base y su carpeta de storage/app/private.
 * - principal: la base del .env, solo si no es de ninguna institución (modo unica o anterior al panel); sus archivos
 *   son storage/app/private sin instituciones/ («.»).
 * Solo salen nombres que cumplen los patrones de Institucion: van a comandos de shell (respaldar.sh) y a pg_dump.
 * La usan plataforma:respaldo-plan (el script) y respaldo:ejecutar (el programador).
 */
final class ObjetivosRespaldo
{
    /**
     * @return array{objetivos: list<array{0: string, 1: string, 2: string}>, omitidos: list<string>}
     *
     * @throws \Throwable si no se puede leer la base de la plataforma
     */
    public static function listar(): array
    {
        $lineas = [];
        $plataforma = (array) config('database.connections.plataforma');
        if (($plataforma['driver'] ?? null) === 'pgsql') {
            $lineas[] = ['plataforma', (string) $plataforma['database'], '-'];
        }
        $vinculadas = [];
        foreach (Institucion::query()->whereNotNull('aprovisionada_en')->orderBy('slug')->get() as $institucion) {
            $vinculadas[] = $institucion->base_datos;
            $lineas[] = [(string) $institucion->slug, (string) $institucion->base_datos, (string) $institucion->almacenamiento];
        }
        $principal = (string) config('database.connections.pgsql.database');
        if ($principal !== '' && ! in_array($principal, $vinculadas, true)) {
            $lineas[] = ['principal', $principal, '.'];
        }

        $objetivos = [];
        $omitidos = [];
        foreach ($lineas as [$objetivo, $base, $archivos]) {
            $valido = (in_array($objetivo, ['plataforma', 'principal'], true) || preg_match(Institucion::PATRON_SLUG, $objetivo))
                && preg_match(Institucion::PATRON_BASE_DATOS, $base)
                && (in_array($archivos, ['-', '.'], true) || preg_match(Institucion::PATRON_ALMACENAMIENTO, $archivos));
            if ($valido) {
                $objetivos[] = [$objetivo, $base, $archivos];
            } else {
                $omitidos[] = $objetivo;
            }
        }

        return ['objetivos' => $objetivos, 'omitidos' => $omitidos];
    }
}
