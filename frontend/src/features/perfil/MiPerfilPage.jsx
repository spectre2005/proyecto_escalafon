import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api, { apiErrorMessage } from '../../axios'
import Icon from '../../components/ui/Icon'
import { useManualQuery } from '../../shared/queries/useManualQuery'

const tarjeta = 'rounded-2xl border border-slate-200 bg-white p-5 sm:p-6'
const entrada = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800'
const vacio = { password_actual: '', password: '', password_confirmation: '' }

const fecha = valor => (valor || '').slice(0, 10).split('-').reverse().join('/')

/** Texto del tiempo de uso de la institución (solo llega a quien administra). */
function textoServicio(servicio) {
  if (servicio.estado === 'vigente') return `Vigente hasta el ${fecha(servicio.vence_el)} (${servicio.dias_restantes === 0 ? 'vence hoy' : `quedan ${servicio.dias_restantes} día${servicio.dias_restantes === 1 ? '' : 's'}`}).`
  if (servicio.estado === 'en_gracia') return `Venció el ${fecha(servicio.vence_el)}. El sistema seguirá funcionando hasta el ${fecha(servicio.gracia_hasta)}.`
  return 'El tiempo de uso venció.'
}

/** Fila de una sección: ícono, título, detalle y, si hace falta, una acción a la derecha. */
function Fila({ icono, titulo, children, accion = null }) {
  return <div className="flex flex-wrap items-center gap-4 py-4 first:pt-0 last:pb-0">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700"><Icon name={icono} size={18} /></span>
    <div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-800">{titulo}</p><p className="mt-0.5 text-xs text-slate-500">{children}</p></div>
    {accion}
  </div>
}

/**
 * Campo de contraseña que el navegador no rellena solo: nace de solo lectura y se habilita al enfocarlo (los
 * navegadores no autocompletan campos de solo lectura y algunos ignoran autocomplete="off").
 */
function CampoClave({ etiqueta, valor, onChange, disabled, autoFocus = false }) {
  const [editable, setEditable] = useState(false)
  return <label className="grid gap-2 text-xs font-medium text-slate-600">{etiqueta}
    <input type="password" required minLength={8} autoComplete="new-password" readOnly={!editable} onFocus={() => setEditable(true)} autoFocus={autoFocus}
      value={valor} onChange={onChange} disabled={disabled} className={entrada} />
  </label>
}

/** Formulario de la ventana; se monta al abrirla, así siempre empieza vacío. */
function FormularioPassword({ onCancel, onCambiada }) {
  const [datos, setDatos] = useState(vacio)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = campo => event => setDatos({ ...datos, [campo]: event.target.value })
  async function cambiar(event) {
    event.preventDefault()
    if (busy) return
    if (datos.password !== datos.password_confirmation) {
      setError('Las contraseñas nuevas no coinciden.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api.put('/auth/password', datos)
      onCambiada()
    } catch (failure) {
      setError(apiErrorMessage(failure))
      setBusy(false)
    }
  }
  return <form onSubmit={cambiar} aria-busy={busy} autoComplete="off">
    <h2 id="cambiar-password-titulo" className="text-lg font-semibold text-slate-800">Cambiar contraseña</h2>
    <p className="mt-1 text-xs text-slate-500">Al cambiarla, se cerrarán tus sesiones abiertas en otros equipos. Si la nueva no cumple las reglas de seguridad, se te indicará qué falta.</p>
    {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    <div className="mt-5 grid gap-4">
      <CampoClave etiqueta="Contraseña actual" valor={datos.password_actual} onChange={set('password_actual')} disabled={busy} autoFocus />
      <CampoClave etiqueta="Nueva contraseña" valor={datos.password} onChange={set('password')} disabled={busy} />
      <CampoClave etiqueta="Repite la nueva contraseña" valor={datos.password_confirmation} onChange={set('password_confirmation')} disabled={busy} />
    </div>
    <div className="mt-6 flex justify-end gap-2">
      <button type="button" onClick={onCancel} disabled={busy} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm disabled:opacity-50">Cancelar</button>
      <button type="submit" disabled={busy} className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Guardando…' : 'Guardar'}</button>
    </div>
  </form>
}

/** Opción «Cambiar contraseña»: abre la ventana con el formulario. */
function CambiarPassword() {
  const dialog = useRef(null)
  const [abierto, setAbierto] = useState(false)
  const [aviso, setAviso] = useState('')
  function abrir() {
    setAviso('')
    setAbierto(true)
  }
  useEffect(() => {
    if (abierto && !dialog.current.open) dialog.current.showModal()
  }, [abierto])
  function cerrar() {
    if (dialog.current?.open) dialog.current.close()
    setAbierto(false)
  }
  return <section aria-labelledby="seguridad" className={tarjeta}>
    <h2 id="seguridad" className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Seguridad</h2>
    <Fila icono="shield" titulo="Contraseña" accion={<button type="button" onClick={abrir} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-teal-800 hover:bg-slate-50">Cambiar contraseña</button>}>
      Cámbiala si crees que otra persona la conoce.
    </Fila>
    {aviso && <p role="status" className="mt-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-800">{aviso}</p>}
    <dialog ref={dialog} aria-labelledby="cambiar-password-titulo" onClose={() => setAbierto(false)}
      onCancel={event => { if (dialog.current.querySelector('form[aria-busy="true"]')) event.preventDefault() }}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-2xl border-0 bg-white p-6 text-slate-800 shadow-2xl backdrop:bg-slate-900/50">
      {abierto && <FormularioPassword onCancel={cerrar} onCambiada={() => { cerrar(); setAviso('Contraseña cambiada. Se cerraron tus sesiones en otros equipos.') }} />}
    </dialog>
  </section>
}

export default function MiPerfilPage() {
  const { data, error, loading, retry } = useManualQuery('/auth/perfil')
  const perfil = data?.data

  const encabezado = <>
    <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-teal-700">Cuenta</p>
    <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-800">Mi perfil</h1>
    <p className="mt-3 text-sm text-slate-500">Datos de tu cuenta y de tu acceso al sistema. Tu nombre y tu correo los registró la institución y no se cambian aquí.</p>
  </>
  if (loading) return <div className="mx-auto max-w-3xl">{encabezado}<p role="status" className="mt-6 text-sm text-slate-500">Cargando tu perfil…</p></div>
  if (error || !perfil) return <div className="mx-auto max-w-3xl">{encabezado}<div role="alert" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm"><p className="text-rose-700">{error ? apiErrorMessage(error) : 'No se pudo cargar tu perfil.'}</p><button type="button" onClick={retry} className="mt-3 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium">Reintentar</button></div></div>

  const { cuenta, rol, acceso_hasta: accesoHasta, legajo_usuario_id: legajoUsuarioId, servicio } = perfil
  const nombre = [cuenta.nombres, cuenta.apellido_paterno, cuenta.apellido_materno].filter(Boolean).join(' ')
  const iniciales = [cuenta.nombres, cuenta.apellido_paterno].filter(Boolean).map(valor => valor.charAt(0)).join('').toUpperCase()

  return <div className="mx-auto max-w-3xl">
    {encabezado}
    <div className="mt-6 grid gap-5">
      <section aria-label="Tu cuenta" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="h-16 bg-teal-50" />
        <div className="flex flex-wrap items-end gap-4 px-5 pb-5 sm:px-6">
          <span className="-mt-8 grid size-20 shrink-0 place-items-center rounded-full border-4 border-white bg-teal-100 text-2xl font-semibold text-teal-800">{iniciales}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold text-slate-800">{nombre}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="max-w-full truncate text-xs text-slate-500">{cuenta.email_institucional}</span>
              {rol && <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-medium text-teal-800 ring-1 ring-inset ring-teal-100">{rol}</span>}
            </div>
          </div>
          {legajoUsuarioId && <Link to={`/legajos/${legajoUsuarioId}`} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-teal-800 hover:bg-slate-50"><Icon name="folder" size={16} />Ver mi legajo</Link>}
        </div>
      </section>

      {(accesoHasta || servicio) && <section aria-labelledby="mi-acceso" className={tarjeta}>
        <h2 id="mi-acceso" className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Mi acceso</h2>
        <div className="divide-y divide-slate-100">
          {accesoHasta && <Fila icono="clock" titulo={`Tu acceso vence el ${fecha(accesoHasta)}`}>Para ampliarlo, coordina con quien administra el sistema.</Fila>}
          {servicio && <Fila icono="clock" titulo="Tiempo de uso del sistema">{textoServicio(servicio)}</Fila>}
        </div>
      </section>}

      <CambiarPassword />
    </div>
  </div>
}
