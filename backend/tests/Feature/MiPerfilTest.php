<?php

namespace Tests\Feature;

use App\Models\Legajo;
use App\Models\Usuario;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * «Mi perfil»: datos de la propia cuenta, sin datos del legajo ni lista de permisos; un solo rol; enlace al legajo propio
 * solo con legajo.ver; el tiempo de uso de la institución solo para quien administra.
 */
class MiPerfilTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/auth/perfil';

    public function test_requires_a_session(): void
    {
        $this->getJson(self::URL)->assertUnauthorized();
    }

    public function test_the_administrator_sees_one_role_and_their_legajo_without_personal_data_or_permissions(): void
    {
        $admin = $this->actuarComo(Usuario::factory()->create(['email_institucional' => 'jefe.orh@example.test', 'domicilio' => 'DOMICILIO_PRIVADO']));
        // Un rol sobrante en la base (como el antiguo de configuración de funcionalidades) no se muestra junto al principal.
        $this->asignarRol($admin, 'rol_antiguo', rol: ['nombre' => 'Configuración de funcionalidades']);
        Legajo::factory()->create(['usuario_id' => $admin->id, 'estado_legajo' => 'activo']);

        $respuesta = $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.cuenta.id', $admin->id)
            ->assertJsonPath('data.cuenta.email_institucional', 'jefe.orh@example.test')
            ->assertJsonPath('data.rol', 'ADMIN')
            ->assertJsonPath('data.acceso_hasta', null)
            ->assertJsonPath('data.legajo_usuario_id', $admin->id)
            ->assertJsonPath('data.servicio', null)
            ->assertJsonMissingPath('data.permisos')
            ->assertJsonMissingPath('data.cuenta.ultimo_acceso');
        $this->assertStringNotContainsString('DOMICILIO_PRIVADO', $respuesta->getContent());
        $this->assertStringNotContainsString('Configuración de funcionalidades', $respuesta->getContent());
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.usuario.rol', 'ADMIN');
    }

    public function test_an_assistant_sees_when_their_access_ends(): void
    {
        $usuario = $this->asignarRol(Usuario::factory()->create(), 'asistente_legajo', rol: ['nombre' => 'Asistente de legajos'])->refresh();
        $usuario->usuarioRolesPorUsuario()->update(['vigente_hasta' => today()->addMonth()->toDateString()]);
        Sanctum::actingAs($usuario->fresh());

        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.rol', 'Asistente de legajos')
            ->assertJsonPath('data.acceso_hasta', today()->addMonth()->toDateString())
            ->assertJsonPath('data.servicio', null)
            ->assertJsonPath('data.legajo_usuario_id', null);
    }

    public function test_the_legajo_link_needs_permission_to_see_legajos(): void
    {
        config(['permisos.roles.solo_configuracion' => ['configuracion.modulos']]);
        $usuario = $this->asignarRol(Usuario::factory()->create(), 'solo_configuracion')->refresh();
        Legajo::factory()->create(['usuario_id' => $usuario->id, 'estado_legajo' => 'activo']);
        Sanctum::actingAs($usuario);

        $this->getJson(self::URL)->assertOk()->assertJsonPath('data.legajo_usuario_id', null);
    }

    public function test_a_temporary_password_must_be_changed_first(): void
    {
        $usuario = $this->actuarComo();
        $usuario->forceFill(['debe_cambiar_password' => true])->save();

        $this->getJson(self::URL)->assertForbidden()->assertJsonPath('codigo', 'cambio_password_requerido');
    }
}
