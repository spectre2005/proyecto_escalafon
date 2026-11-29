import { useState } from 'react'
import { apiErrorMessage } from '../../axios'
import { usePuede } from '../auth/session'
import { actualizarElementoCatalogo, crearElementoCatalogo } from '../legajos/api/catalogosApi'
import FormularioCatalogo from '../legajos/components/seccion02/FormularioCatalogo'
import PanelCatalogo from '../legajos/components/seccion02/PanelCatalogo'
import { rutaUnidad } from '../legajos/config/catalogosVinculo'
import { equivalenciaPuesto } from '../legajos/config/puestosSugeridos'
import { categoriasDocente, condicionesDocente, gruposOcupacionales } from '../legajos/config/seccion02'
import { useLiveQuery } from '../../shared/queries/useLiveQuery'
import { SIN_GRUPO, filasPuestos } from './catalogosFiltro'

// Panel «Puestos» de Configuración, con la misma lista que ofrece «Puesto» en el registro de personal: por tipo de
// personal, los puestos del catálogo (se editan y desactivan; nada se borra) y las denominaciones sugeridas que aún no
// están en él (provisionales, en puestosSugeridos.js). Una sugerida se edita guardándola en el catálogo (con su grupo ya
// elegido) y se quita registrándola como puesto general desactivado (denominacionesQuitadas): deja de sugerirse también
// en el registro de personal y se recupera al reactivarla. El grupo ocupacional es del personal administrativo; en
// docentes se muestra la condición y categoría que fija el puesto.

const TIPOS = [
  { id: 'administrativo', titulo: 'Administrativo' },
  { id: 'docente', titulo: 'Docente' },
]
const nombreGrupo = { ...gruposOcupacionales, [SIN_GRUPO]: 'Sin grupo' }
const boton = 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50'
const filtroSelect = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-teal-600'
const sino = valor => valor === true ? 'Sí' : valor === false ? 'No' : '—'

// «Ordinario · Principal» o «Contratado»: lo que el registro autocompleta al elegir ese puesto docente.
function condicionDocente(nombre) {
  const { condicion_docente: condicion, categoria } = equivalenciaPuesto('docente', nombre)
  return [condicionesDocente[condicion], categoriasDocente[categoria]].filter(Boolean).join(' · ') || '—'
}

export default function PuestosConfig() {
  const consulta = useLiveQuery('/catalogos-vinculo')
  const datos = consulta.data?.data
  const puedeEditar = usePuede('catalogos.gestionar')
  const [tipo, setTipo] = useState('administrativo')
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState({})
  const [verInactivos, setVerInactivos] = useState(false)
  const [formulario, setFormulario] = useState(null)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [porQuitar, setPorQuitar] = useState('')
  const administrativo = tipo === 'administrativo'
  const { catalogo, sugeridas } = filasPuestos(datos?.puestos, tipo, { busqueda, verInactivos, ...filtros })
  const lista = [...catalogo].sort((a, b) => (a.activo === false) - (b.activo === false) || a.nombre.localeCompare(b.nombre, 'es'))
  const inactivos = (datos?.puestos || []).filter(p => p.tipo_personal === tipo && p.activo === false).length
  const conFiltro = busqueda || Object.values(filtros).some(Boolean)
  const filtrar = filtro => event => setFiltros(actual => ({ ...actual, [filtro]: event.target.value }))
  const unidad = id => rutaUnidad(datos?.unidades, id).join(' › ')

  function cambiarTipo(id) {
    setTipo(id)
    setFormulario(null)
    setBusqueda('')
    setFiltros({})
    setPorQuitar('')
    setAviso('')
    setError('')
  }
  const grupoUnico = sugerida => sugerida.grupos.length === 1 ? sugerida.grupos[0] : ''
  // Quitar una sugerida = guardarla como puesto general y desactivarlo: no se borra nada y queda auditado.
  async function quitarSugerida(sugerida) {
    setOcupado(sugerida.id)
    setAviso('')
    setError('')
    try {
      const respuesta = await crearElementoCatalogo('puestos', { nombre: sugerida.nombre, tipo_personal: tipo, unidad_organica_id: null, grupo_ocupacional: grupoUnico(sugerida) || null, es_cargo_confianza: false })
      await actualizarElementoCatalogo('puestos', respuesta.data.data.id, { activo: false })
      setAviso(`«${sugerida.nombre}» ya no se sugiere, aquí ni en el registro de personal. Para recuperarla, marca «Mostrar desactivados» y reactívala.`)
      consulta.retry()
    } catch (fallo) {
      setError(apiErrorMessage(fallo))
    } finally {
      setOcupado('')
      setPorQuitar('')
    }
  }
  async function alternarActivo(puesto) {
    setOcupado(puesto.id)
    setAviso('')
    setError('')
    try {
      await actualizarElementoCatalogo('puestos', puesto.id, { activo: puesto.activo === false })
      setAviso(puesto.activo === false ? `«${puesto.nombre}» vuelve a ofrecerse en el registro de personal.` : `«${puesto.nombre}» quedó desactivado. Los vínculos que ya lo usan lo conservan.`)
      consulta.retry()
    } catch (fallo) {
      setError(apiErrorMessage(fallo))
    } finally {
      setOcupado('')
    }
  }

  const columnas = [
    ['Unidad', p => p.origen === 'sugerida' ? 'Cualquiera' : unidad(p.unidad_organica_id) || 'Cualquiera'],
    administrativo
      ? ['Grupo ocupacional', p => (p.origen === 'sugerida' ? p.grupos : [p.grupo_ocupacional].filter(Boolean)).map(g => gruposOcupacionales[g]).join(' o ') || 'Sin grupo']
      : ['Condición y categoría', p => condicionDocente(p.nombre)],
    ['Condiciones', p => p.origen === 'sugerida' ? '—' : [p.es_cargo_confianza && 'Confianza', `DJBR ${sino(p.obligado_djbr)}`,
      `Colegiatura ${sino(p.exige_colegiatura)}`, `Prueba ${sino(p.tiene_periodo_prueba)}`].filter(Boolean).join(' · ')],
  ]

  return <section aria-label="Puestos" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 className="font-semibold text-slate-800">Puestos</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">Lo mismo que ofrece «Puesto» en el registro de personal: los puestos del catálogo y las denominaciones sugeridas. Una sugerida se edita guardándola en el catálogo, o se quita para que deje de ofrecerse. Nada se elimina: lo desactivado o quitado deja de ofrecerse, se recupera con «Mostrar desactivados» y los vínculos ya registrados conservan su valor.</p>
      </div>
      {puedeEditar && !formulario && datos && <button type="button" onClick={() => setFormulario({ registro: null, contexto: { tipoPersonal: tipo } })} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white">+ Nuevo puesto</button>}
    </div>

    <div role="tablist" aria-label="Tipo de personal" className="mt-6 flex flex-wrap gap-2">
      {TIPOS.map(item => <button key={item.id} id={`puestos-${item.id}`} type="button" role="tab" aria-selected={tipo === item.id} onClick={() => cambiarTipo(item.id)}
        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${tipo === item.id ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
        {item.titulo}{datos && <span className={`ml-1.5 tabular-nums ${tipo === item.id ? 'text-teal-100' : 'text-slate-400'}`}>{datos.puestos.filter(p => p.tipo_personal === item.id && p.activo !== false).length}</span>}
      </button>)}
    </div>

    {!puedeEditar && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Puedes consultar los puestos. Para crearlos o corregirlos se necesita el permiso «catalogos.gestionar».</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-teal-50 p-3 text-sm text-teal-800">{aviso}</p>}
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {consulta.error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">No se pudieron cargar los puestos. <button type="button" className="underline" onClick={consulta.retry}>Reintentar</button></p>}

    {formulario && datos && <PanelCatalogo titulo={formulario.registro ? 'Editar puesto' : 'Nuevo puesto'} onCerrar={() => setFormulario(null)}>
      <FormularioCatalogo key={formulario.registro?.id || formulario.contexto?.texto || 'nuevo'} catalogo="puestos" registro={formulario.registro} contexto={formulario.contexto || {}} opciones={datos}
        onCancel={() => setFormulario(null)}
        onGuardado={item => { setFormulario(null); setAviso(formulario.registro ? `Se guardaron los cambios de «${item.nombre}».` : `Se agregó «${item.nombre}» al catálogo con el código ${item.codigo}.`); consulta.retry() }} />
    </PanelCatalogo>}

    <div className="mt-5 flex flex-wrap items-center gap-2">
      <label className="min-w-0 flex-1 sm:max-w-xs" role="search">
        <span className="sr-only">Buscar puestos</span>
        <input type="search" value={busqueda} onChange={event => setBusqueda(event.target.value)} placeholder="Buscar por nombre o código"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-teal-600" />
      </label>
      {administrativo && <label><span className="sr-only">Grupo ocupacional</span><select className={filtroSelect} value={filtros.grupo || ''} onChange={filtrar('grupo')}>
        <option value="">Todos los grupos</option>
        {Object.entries(nombreGrupo).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
      </select></label>}
      {datos && <label><span className="sr-only">Unidad orgánica</span><select className={`${filtroSelect} max-w-56`} value={filtros.unidad || ''} onChange={filtrar('unidad')}>
        <option value="">Todas las unidades</option>
        {[...datos.unidades].filter(u => u.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
      </select></label>}
      {inactivos > 0 && <label className="ml-auto flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" className="size-4 accent-teal-700" checked={verInactivos} onChange={event => setVerInactivos(event.target.checked)} />Mostrar desactivados ({inactivos})</label>}
    </div>

    {!datos && !consulta.error && <p role="status" className="mt-4 text-sm text-slate-500">Cargando puestos…</p>}
    {datos && <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[680px] text-left text-sm" aria-labelledby={`puestos-${tipo}`}>
        <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Puesto</th>
            {columnas.map(([encabezado]) => <th key={encabezado} scope="col" className="px-4 py-2.5 font-semibold">{encabezado}</th>)}
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Personas</th>
            {puedeEditar && <th scope="col" className="px-4 py-2.5"><span className="sr-only">Acciones</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lista.length === 0 && sugeridas.length === 0 && <tr><td colSpan={10} className="px-4 py-6 text-center text-sm text-slate-500">
            {conFiltro ? 'No hay puestos con esa búsqueda o esos filtros.' : 'Todavía no hay puestos de este tipo de personal.'}
          </td></tr>}
          {lista.length > 0 && <tr className="bg-slate-50/60"><th colSpan={10} scope="colgroup" className="px-4 py-2 text-xs font-semibold text-slate-500">Puestos del catálogo</th></tr>}
          {lista.map(puesto => <tr key={puesto.id} className={puesto.activo === false ? 'bg-slate-50/70 text-slate-400' : 'text-slate-700'}>
            <th scope="row" className="px-4 py-3 font-medium">
              <span className={puesto.activo === false ? '' : 'text-slate-800'}>{puesto.nombre}</span>
              <span className="block text-xs font-normal tabular-nums text-slate-400">{puesto.codigo}{puesto.activo === false ? ' · desactivado' : ''}</span>
            </th>
            {columnas.map(([encabezado, valor]) => <td key={encabezado} className="px-4 py-3 text-xs">{valor(puesto)}</td>)}
            <td className="px-4 py-3 text-right tabular-nums">{puesto.personas}</td>
            {puedeEditar && <td className="px-4 py-3"><div className="flex justify-end gap-2">
              {puesto.activo !== false && <button type="button" className={boton} onClick={() => setFormulario({ registro: puesto })} aria-label={`Editar ${puesto.nombre}`}>Editar</button>}
              <button type="button" className={boton} disabled={ocupado === puesto.id} onClick={() => alternarActivo(puesto)}>{puesto.activo === false ? 'Reactivar' : 'Desactivar'}</button>
            </div></td>}
          </tr>)}
          {sugeridas.length > 0 && <tr className="bg-slate-50/60"><th colSpan={10} scope="colgroup" className="px-4 py-2 text-xs font-semibold text-slate-500">Denominaciones sugeridas <span className="font-normal">(provisionales; aún no están en el catálogo)</span></th></tr>}
          {sugeridas.map(sugerida => <tr key={sugerida.id} className="text-slate-600">
            <th scope="row" className="px-4 py-3 font-medium">
              <span className="text-slate-700">{sugerida.nombre}</span>
              <span className="block text-xs font-normal text-slate-400">Sugerida</span>
            </th>
            {columnas.map(([encabezado, valor]) => <td key={encabezado} className="px-4 py-3 text-xs">{valor(sugerida)}</td>)}
            <td className="px-4 py-3 text-right tabular-nums text-slate-400">—</td>
            {puedeEditar && <td className="px-4 py-3"><div className="flex flex-wrap items-center justify-end gap-2">
              {porQuitar === sugerida.id ? <>
                <span className="text-xs text-slate-600">¿Quitar de las sugerencias?</span>
                <button type="button" className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50" disabled={ocupado === sugerida.id} onClick={() => quitarSugerida(sugerida)}>{ocupado === sugerida.id ? 'Quitando…' : 'Sí, quitar'}</button>
                <button type="button" className={boton} disabled={ocupado === sugerida.id} onClick={() => setPorQuitar('')}>Cancelar</button>
              </> : <>
                <button type="button" className={boton} disabled={!!formulario || !!ocupado} aria-label={`Editar ${sugerida.nombre} y guardarla en el catálogo`}
                  onClick={() => setFormulario({ registro: null, contexto: { texto: sugerida.nombre, tipoPersonal: tipo, grupo: grupoUnico(sugerida) } })}>Editar</button>
                <button type="button" className={boton} disabled={!!formulario || !!ocupado} onClick={() => { setPorQuitar(sugerida.id); setAviso(''); setError('') }}>Quitar</button>
              </>}
            </div></td>}
          </tr>)}
        </tbody>
      </table>
    </div>}
  </section>
}
