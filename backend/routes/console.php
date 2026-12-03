<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('legajo:recibir-respuestas')->everyMinute()->withoutOverlapping(10);

// Archivos que quedaron sin revisar (cargados antes del antivirus) y, los domingos, todos con las firmas del día.
Schedule::command('antivirus:escanear')->dailyAt('02:30')->withoutOverlapping(120);
Schedule::command('antivirus:escanear --todos')->weeklyOn(0, '03:30')->withoutOverlapping(240);

// Respaldo diario de la plataforma y de cada institución, y cada domingo su prueba de restauración (config/respaldo.php).
// Solo donde RESPALDO_PROGRAMADO=true (producción); onOneServer no hace falta: hay un solo scheduler.
if (config('respaldo.programado')) {
    Schedule::command('respaldo:ejecutar')->dailyAt(config('respaldo.hora'))->timezone(config('respaldo.zona_horaria'))
        ->withoutOverlapping(240);
    Schedule::command('respaldo:verificar')->weeklyOn(0, config('respaldo.hora_verificacion'))
        ->timezone(config('respaldo.zona_horaria'))->withoutOverlapping(240);
}
