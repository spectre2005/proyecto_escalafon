<?php

/*
 * Respaldo programado (respaldo:ejecutar y respaldo:verificar, en routes/console.php): lo ejecuta el contenedor
 * «scheduler». Guarda con el mismo formato que docker/produccion/respaldar.sh (CARPETA/AAAAMMDD-HHMMSS/<objetivo>/
 * base.dump, archivos.tar.gz, SHA256SUMS), así restaurar.sh sirve para los dos. La copia externa a Google Drive la
 * sigue haciendo el script del servidor (necesita rclone): el respaldo programado queda en «no_configurada».
 */
return [
    // Activo solo donde se pide (producción lo activa en docker-compose.produccion.yml); en desarrollo, apagado.
    'programado' => (bool) env('RESPALDO_PROGRAMADO', false),

    // Carpeta dentro del contenedor. En producción es el volumen «respaldos», montado en /respaldos.
    'carpeta' => env('RESPALDO_CARPETA', storage_path('app/respaldos')),

    // Días que se conservan (los protegidos con .conservar nunca se borran). La misma variable que usa el script.
    'dias' => (int) env('RESPALDO_DIAS', 14),

    // Hora del respaldo diario y de la verificación semanal (domingo). La aplicación trabaja en UTC: estas horas, y el
    // nombre de cada carpeta (AAAAMMDD-HHMMSS), van en esta zona, la misma que el servidor y que respaldar.sh.
    'zona_horaria' => env('RESPALDO_ZONA_HORARIA', 'America/Lima'),
    'hora' => env('RESPALDO_HORA', '02:00'),
    'hora_verificacion' => env('RESPALDO_HORA_VERIFICACION', '04:00'),

    // Tiempo máximo de cada pg_dump, pg_restore o tar, en segundos.
    'tiempo_maximo' => (int) env('RESPALDO_TIEMPO_MAXIMO', 3600),
];
