import { Navigate, useSearchParams } from 'react-router-dom'
import { usePuede } from '../auth/session'
import PanelesConfiguracion from './PanelesConfiguracion'
import InstitucionConfig from './InstitucionConfig'
import CorreoRequerimientosConfig from './CorreoRequerimientosConfig'
import CatalogosVinculoConfig from './CatalogosVinculoConfig'
import PuestosConfig from './PuestosConfig'

export default function SettingsPage() {
  const [params] = useSearchParams()
  const canEdit = usePuede('sistema.administrar')

  if (params.get('pestana') === 'funcionalidades') return <Navigate to="/accesos-y-custodia" replace />
  if (!canEdit) return <p role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">La configuración institucional requiere permisos de administración.</p>

  return <div>
    <p className="text-xs font-semibold uppercase tracking-[.2em] text-teal-700">Administración</p>
    <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-800">Configuración</h1>
    <p className="mt-3 text-sm text-slate-500">Selecciona una categoría para ver sus opciones.</p>
    <PanelesConfiguracion inicial={params.has('gmail') ? 'correo' : null} secciones={[
      { id: 'institucion', titulo: 'Institución y apariencia', descripcion: 'Datos, logo, colores y reportes', icono: 'building', contenido: <InstitucionConfig /> },
      { id: 'correo', titulo: 'Correo de requerimientos', descripcion: 'Cuenta institucional y conexión', icono: 'settings', contenido: <CorreoRequerimientosConfig /> },
      { id: 'unidades', titulo: 'Unidades orgánicas', descripcion: 'Estructura de la institución y sus puestos por grupo', icono: 'building', contenido: <CatalogosVinculoConfig catalogos={['unidades']} titulo="Unidades orgánicas"
        descripcion="Oficinas, facultades y demás unidades donde trabaja el personal. Filtra por grupo ocupacional para ver las unidades con puestos de ese grupo. Nada se elimina: una unidad desactivada deja de ofrecerse y los vínculos ya registrados la conservan." /> },
      { id: 'puestos', titulo: 'Puestos', descripcion: 'Administrativos y docentes, como en el registro de personal', icono: 'users', contenido: <PuestosConfig /> },
    ]} />
  </div>
}
