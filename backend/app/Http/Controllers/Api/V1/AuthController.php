<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Legajo;
use App\Models\Plataforma\Institucion;
use App\Models\Usuario;
use App\Models\UsuarioRol;
use App\Support\LimiteInicioSesion;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => 'required|email|max:255', 'password' => 'required|string|max:255']);
        $email = mb_strtolower(trim($data['email']));
        // Límite por correo e IP y, además, por cuenta desde cualquier IP (LimiteInicioSesion).
        if (($segundos = LimiteInicioSesion::espera('institucion', $email, $request->ip())) !== null) {
            return response()->json(['message' => "Demasiados intentos. Intenta de nuevo en {$segundos} segundos."], 429)
                ->header('Retry-After', (string) $segundos);
        }

        // Cualquier rechazo (clave mala, cuenta inactiva o sin permisos) responde igual,
        // para no confirmar si la contraseña era correcta.
        if (! Auth::guard('web')->attempt(['email_institucional' => $email, 'password' => $data['password'], 'activo' => true])
            || $request->user()->permisos() === []) {
            Auth::guard('web')->logout();
            LimiteInicioSesion::fallo('institucion', $email, $request->ip());
            throw ValidationException::withMessages(['email' => 'Correo o contraseña incorrectos.']);
        }

        LimiteInicioSesion::exito('institucion', $email, $request->ip());
        $request->session()->regenerate();
        // Huella de la contraseña desde el inicio de la sesión, con la misma clave y cálculo que AuthenticateSession
        // de Sanctum (que solo la guarda al terminar una petición que ya traía usuario). Así, si la contraseña cambia
        // (p. ej. la restablece la plataforma), también se cierra una sesión que solo llegó a iniciarse.
        $guard = Auth::guard('web');
        $request->session()->put('password_hash_web', $guard->hashPasswordForCookie($request->user()->getAuthPassword()));
        // Sin tocar updated_at: lo usa la edición del legajo para detectar cambios ajenos.
        Usuario::withoutTimestamps(fn () => $request->user()->forceFill(['ultimo_acceso' => now()])->saveQuietly());

        return $this->sesion($request->user());
    }

    public function me(Request $request): JsonResponse
    {
        if ($request->user()->permisos() === []) {
            $this->cerrar($request);
            abort(401, 'La sesión ya no es válida.');
        }

        return $this->sesion($request->user());
    }

    public function logout(Request $request): JsonResponse
    {
        $this->cerrar($request);

        return response()->json(['message' => 'Sesión cerrada.']);
    }

    /**
     * Cambio de la propia contraseña, con la actual. Quita la marca de contraseña temporal (debe_cambiar_password), que
     * bloquea el resto del sistema (ExigeCambioPassword). La nueva sigue Password::defaults() y no puede ser la misma.
     */
    public function cambiarPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'password_actual' => 'required|string|max:255',
            'password' => ['required', 'string', 'max:255', 'confirmed', Password::defaults()],
        ], [
            'password.confirmed' => 'Las contraseñas nuevas no coinciden.',
            // Política de Password::defaults() (en producción, más estricta): mensajes propios, no claves sin traducir.
            'password.min' => 'La nueva contraseña debe tener al menos :min caracteres.',
            'password.password.letters' => 'La nueva contraseña debe tener letras.',
            'password.password.mixed' => 'La nueva contraseña debe tener mayúsculas y minúsculas.',
            'password.password.numbers' => 'La nueva contraseña debe tener números.',
        ]);
        /** @var Usuario $usuario */
        $usuario = $request->user();
        if (! Hash::check($data['password_actual'], $usuario->password)) {
            throw ValidationException::withMessages(['password_actual' => 'La contraseña actual no es correcta.']);
        }
        if (Hash::check($data['password'], $usuario->password)) {
            throw ValidationException::withMessages(['password' => 'La nueva contraseña debe ser distinta de la actual.']);
        }
        $usuario->forceFill(['password' => $data['password'], 'debe_cambiar_password' => false])->save();
        // La sesión sigue abierta con un identificador nuevo.
        $request->session()->regenerate();

        return $this->sesion($usuario);
    }

    /** Orden para elegir el rol que se muestra cuando una cuenta tiene varios vigentes. */
    private const PRIORIDAD_ROLES = ['ADMIN', 'suplente_legajo', 'asistente_legajo'];

    /**
     * «Mi perfil»: datos de la propia cuenta, sin datos del legajo (domicilio, familiares, salud…). El nombre y el correo
     * solo se muestran: el correo lo entregó la institución y el nombre es el de la persona en el legajo. Se muestra un
     * solo rol (el principal) y su fecha de término solo si la tiene (asistentes y suplentes).
     */
    public function perfil(Request $request): JsonResponse
    {
        /** @var Usuario $usuario */
        $usuario = $request->user();
        $rol = $this->rolPrincipal($usuario);
        // Enlace a su propio legajo solo si puede ver legajos.
        $tieneLegajo = $usuario->tienePermiso('legajo.ver') && Legajo::query()->where('usuario_id', $usuario->id)->exists();
        $servicio = $usuario->tienePermiso('sistema.administrar') && app()->bound(Institucion::class)
            ? app(Institucion::class)->servicio()
            : null;

        return response()->json(['data' => [
            'cuenta' => $usuario->only(['id', 'nombres', 'apellido_paterno', 'apellido_materno', 'email_institucional']),
            'rol' => $rol?->rol->nombre,
            'acceso_hasta' => $rol?->vigente_hasta?->toDateString(),
            'legajo_usuario_id' => $tieneLegajo ? $usuario->id : null,
            // Sin periodos registrados no hay nada que informar al cliente.
            'servicio' => $servicio && $servicio['estado'] !== 'sin_periodos'
                ? collect($servicio)->only(['estado', 'vence_el', 'gracia_hasta', 'dias_restantes'])
                : null,
        ]]);
    }

    /** Asignación vigente del rol principal: la primera según PRIORIDAD_ROLES; si no, la más antigua. */
    private function rolPrincipal(Usuario $usuario): ?UsuarioRol
    {
        $hoy = today()->toDateString();
        $asignaciones = $usuario->usuarioRolesPorUsuario()->with('rol')
            ->whereNull('revocado_en')->whereDate('vigente_desde', '<=', $hoy)
            ->where(fn (Builder $query): Builder => $query->whereNull('vigente_hasta')->orWhereDate('vigente_hasta', '>=', $hoy))
            ->orderBy('vigente_desde')->get()->filter(fn (UsuarioRol $asignacion): bool => (bool) $asignacion->rol?->activo);
        foreach (self::PRIORIDAD_ROLES as $codigo) {
            if ($encontrada = $asignaciones->first(fn (UsuarioRol $asignacion): bool => $asignacion->rol->codigo === $codigo)) {
                return $encontrada;
            }
        }

        return $asignaciones->first();
    }

    private function sesion(Usuario $usuario): JsonResponse
    {
        return response()->json(['data' => [
            'usuario' => [...$usuario->only(['id', 'nombres', 'apellido_paterno', 'apellido_materno', 'email_institucional']),
                'rol' => $this->rolPrincipal($usuario)?->rol->nombre],
            'permisos' => $usuario->permisos(),
            've_datos_sensibles' => $usuario->veDatosSensibles(),
            'debe_cambiar_password' => (bool) $usuario->debe_cambiar_password,
            'aviso_servicio' => $this->avisoServicio($usuario),
        ]]);
    }

    /**
     * Aviso del tiempo de uso, solo para quien administra la institución (por subdominio): por vencer (desde
     * plataforma.aviso_vencimiento_dias antes) o vencido en días de gracia. El resto del personal no lo ve.
     *
     * @return array<string, mixed>|null
     */
    private function avisoServicio(Usuario $usuario): ?array
    {
        if (! app()->bound(Institucion::class) || ! $usuario->tienePermiso('sistema.administrar')) {
            return null;
        }
        $servicio = app(Institucion::class)->servicio();

        return match (true) {
            $servicio['estado'] === 'en_gracia' => ['tipo' => 'en_gracia', 'vence_el' => $servicio['vence_el'], 'gracia_hasta' => $servicio['gracia_hasta']],
            $servicio['estado'] === 'vigente' && $servicio['dias_restantes'] <= (int) config('plataforma.aviso_vencimiento_dias') => ['tipo' => 'por_vencer', 'vence_el' => $servicio['vence_el'], 'dias_restantes' => $servicio['dias_restantes']],
            default => null,
        };
    }

    private function cerrar(Request $request): void
    {
        Auth::guard('web')->logout();
        // Sin sesión (petición con token, no desde el SPA) no hay nada que invalidar: no debe responder 500.
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
    }
}
