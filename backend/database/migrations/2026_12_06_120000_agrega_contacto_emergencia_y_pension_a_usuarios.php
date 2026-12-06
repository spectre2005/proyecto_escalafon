<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Contacto de emergencia y régimen pensionario en la ficha (sección 01). Todo nullable: los registros existentes no
 * cambian. Son datos sensibles (ExpedienteController::DATOS_PERSONALES_SENSIBLES).
 */
return new class extends Migration
{
    private const COLUMNAS = ['contacto_emergencia_nombre' => 120, 'contacto_emergencia_parentesco' => 40, 'contacto_emergencia_telefono' => 9,
        'regimen_pensionario' => 15, 'afp_nombre' => 60, 'cuspp' => 12, 'fecha_afiliacion_pension' => null];

    /** Solo agrega las que falten: algunas bases de desarrollo ya las tienen de la rama feature/mejoras-escalafon. */
    public function up(): void
    {
        $faltan = array_filter(self::COLUMNAS, fn (string $columna): bool => ! Schema::hasColumn('usuarios', $columna), ARRAY_FILTER_USE_KEY);
        if ($faltan === []) {
            return;
        }
        Schema::table('usuarios', function (Blueprint $table) use ($faltan) {
            foreach ($faltan as $columna => $largo) {
                $largo === null ? $table->date($columna)->nullable() : $table->string($columna, $largo)->nullable();
            }
        });
    }

    public function down(): void
    {
        $existen = array_values(array_filter(array_keys(self::COLUMNAS), fn (string $columna): bool => Schema::hasColumn('usuarios', $columna)));
        if ($existen !== []) {
            Schema::table('usuarios', fn (Blueprint $table) => $table->dropColumn($existen));
        }
    }
};
