<?php

namespace Tests\Feature;

use App\Models\Legajo;
use App\Models\Usuario;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Ficha: contacto de emergencia y régimen pensionario, como datos sensibles. Datos ficticios. */
class FichaContactoPensionTest extends TestCase
{
    use RefreshDatabase;

    public function test_general_record_keeps_emergency_contact_and_pension_scheme_as_sensitive_data(): void
    {
        $persona = Usuario::factory()->create();
        Legajo::factory()->create(['usuario_id' => $persona->id]);
        $this->actuarComo();
        $url = '/api/v1/expedientes/'.$persona->id;

        $this->patchJson($url, ['contacto_emergencia_telefono' => '12345', 'cuspp' => 'ABC', 'regimen_pensionario' => 'banco', 'fecha_afiliacion_pension' => now()->addDay()->toDateString()])
            ->assertUnprocessable()->assertJsonValidationErrors(['contacto_emergencia_telefono', 'cuspp', 'regimen_pensionario', 'fecha_afiliacion_pension']);
        $this->patchJson($url, ['contacto_emergencia_nombre' => 'CONTACTO FICTICIO', 'contacto_emergencia_parentesco' => 'Hermana', 'contacto_emergencia_telefono' => '987654321',
            'regimen_pensionario' => 'afp', 'afp_nombre' => 'AFP FICTICIA', 'cuspp' => '123456ABCDE7', 'fecha_afiliacion_pension' => '2015-03-01'])
            ->assertOk()->assertJsonPath('data.usuario.values.regimen_pensionario', 'afp')->assertJsonPath('data.usuario.values.cuspp', '123456ABCDE7')
            ->assertJsonPath('data.usuario.values.contacto_emergencia_telefono', '987654321');
        $this->assertSame('2015-03-01', $persona->fresh()->fecha_afiliacion_pension->toDateString());

        config(['permisos.roles.SIN_SENSIBLES' => ['legajo.ver', 'personal.ver']]);
        $this->actuarComo(null, 'SIN_SENSIBLES');
        $this->getJson($url)->assertOk()->assertJsonMissingPath('data.usuario.values.cuspp')
            ->assertJsonMissingPath('data.usuario.values.contacto_emergencia_telefono')->assertJsonMissingPath('data.usuario.values.regimen_pensionario');
    }
}
