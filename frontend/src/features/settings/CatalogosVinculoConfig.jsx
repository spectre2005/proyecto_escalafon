import { useState } from 'react'
import { apiErrorMessage } from '../../axios'
import { usePuede } from '../auth/session'
import { actualizarElementoCatalogo } from '../legajos/api/catalogosApi'
import FormularioCatalogo from '../legajos/components/seccion02/FormularioCatalogo'
import PanelCatalogo from '../legajos/components/seccion02/PanelCatalogo'
import { NOMBRES_CATALOGO, normalizar, rutaUnidad } from '../legajos/config/catalogosVinculo'
import { gruposOcupacionales, regimenesLaborales } from '../legajos/config/seccion02'
import { useLiveQuery } from '../../shared/queries/useLiveQuery'
import { SIN_GRUPO, filtrarPuestos, filtrarUnidades, gruposDeUnidad } from './catalogosFiltro'

// Catálogos del vínculo en Configuración: lo que se crea desde el registro de personal también se revisa, corrige y
// desactiva aquí. Nada se borra: un elemento desactivado deja de ofrecerse, pero los vínculos ya registrados lo conservan.
// Con `catalogos` se muestra solo una parte: SettingsPage.jsx usa los paneles «Unidades orgánicas» y «Puestos»; el resto
// de pestañas (tipos, modalidades, procesos y niveles) sigue sin mostrarse (decisión del 18/11/2026).

const PESTANAS = [
  { id: 'unidades', titulo: 'Unidades orgánicas' },
  { id: 'puestos', titulo: 'Puestos' },
  { id: 'tipos_vinculo', titulo: 'Tipos de vínculo' },
  { id: 'modalidades', titulo: 'Modalidades de vínculo' },
  { id: 'procesos', titulo: 'Procesos de selección' },
  { id: 'niveles', titulo: 'Niveles de carrera' },
]
const tiposPersonal = { docente: 'Docente', administrativo: 'Administrativo' }
const colorRegimen = { carrera: 'bg-emerald-50 text-emerald-800', plazo_determinado: 'bg-sky-50 text-sky-800', designado: 'bg-amber-50 text-amber-800' }
const boton = 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50'
const sino = valor => valor === true ? 'Sí' : valor === false ? 'No' : '—'
const filtroSelect = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-teal-600'
const nombreGrupo = { ...gruposOcupacionales, [SIN_GRUPO]: 'Sin grupo' }

// «Profesional 2 · Técnico 1»: los puestos activos de la unidad por grupo ocupacional.
function resumenGrupos(puestos, unidadId) {
  const cuenta = gruposDeUnidad(puestos, unidadId)
  return Object.keys(nombreGrupo).filter(clave => cuenta[clave]).map(clave => `${nombreGrupo[clave]} ${cuenta[clave]}`).join(' · ') || 'Sin puestos'
}

// Posición de un nivel en su escala (ley y grupo), contando solo los activos: «1 de 6 · ingreso».
function posicionNivel(niveles, item) {
  if (item.activo === false) return '—'
  const escala = (niveles || []).filter(n => n.activo !== false && n.regimen_normativo_id === item.regimen_normativo_id && n.grupo_ocupacional === item.grupo_ocupacional)
    .sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo))
  const indice = escala.findIndex(n => n.id === item.id)
  const extremo = escala.length > 1 && indice === 0 ? ' · ingreso' : escala.length > 1 && indice === escala.length - 1 ? ' · máximo' : ''
  return `${indice + 1} de ${escala.length}${extremo}`
}

// Columnas de cada catálogo: [encabezado, valor de la fila].
function columnas(catalogo, datos) {
  const ley = id => datos.regimenes?.find(item => item.id === id)?.nombre
  const unidad = id => rutaUnidad(datos.unidades, id).slice(-1)[0]
  return {
    unidades: [
      ['Tipo', item => datos.tipos_unidad?.[item.tipo] || item.tipo],
      ['Depende de', item => rutaUnidad(datos.unidades, item.unidad_padre_id).join(' › ') || '—'],
      ['Puestos por grupo', item => resumenGrupos(datos.puestos, item.id)],
    ],
    puestos: [
      ['Personal', item => tiposPersonal[item.tipo_personal]],
      ['Unidad', item => unidad(item.unidad_organica_id) || 'Cualquiera'],
      ['Condiciones', item => [item.grupo_ocupacional && gruposOcupacionales[item.grupo_ocupacional], item.es_cargo_confianza && 'Confianza',
        `DJBR ${sino(item.obligado_djbr)}`, `Colegiatura ${sino(item.exige_colegiatura)}`, `Prueba ${sino(item.tiene_periodo_prueba)}`].filter(Boolean).join(' · ')],
    ],
    modalidades: [
      ['Tipo de vínculo', item => <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${colorRegimen[item.regimen_laboral]}`}>{regimenesLaborales[item.regimen_laboral]}</span>],
      ['Para', item => item.tipo_personal ? `${tiposPersonal[item.tipo_personal]}s` : 'Todos'],
      ['Ley', item => ley(item.regimen_normativo_id) || '—'],
      ['Fin previsto', item => item.exige_fin_previsto ? 'Obligatorio' : 'Opcional'],
    ],
    tipos_vinculo: [
      ['Descripción', item => item.descripcion || '—'],
      ['Modalidades', item => (datos.modalidades || []).filter(m => m.regimen_laboral === item.codigo && m.activo !== false).map(m => m.nombre).join(', ') || '—'],
    ],
    procesos: [
      ['Se usa en', () => 'Carrera y plazo determinado'],
    ],
    niveles: [
      ['Ley', item => ley(item.regimen_normativo_id) || '—'],
      ['Grupo', item => gruposOcupacionales[item.grupo_ocupacional] || item.grupo_ocupacional],
      ['Posición', item => posicionNivel(datos.niveles, item)],
    ],
  }[catalogo]
}

const DESCRIPCION = 'Lo que se elige al registrar personal y en la sección 02. Lo creado desde el registro aparece aquí. Nada se elimina: se desactiva y los vínculos ya registrados conservan su valor.'

export default function CatalogosVinculoConfig({ catalogos = PESTANAS.map(item => item.id), titulo = 'Catálogos del vínculo', descripcion = DESCRIPCION }) {
  const consulta = useLiveQuery('/catalogos-vinculo')
  const datos = consulta.data?.data
  const puedeEditar = usePuede('catalogos.gestionar')
  const pestanas = PESTANAS.filter(item => catalogos.includes(item.id))
  const [pestana, setPestana] = useState(pestanas[0].id)
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState({})
  const [verInactivos, setVerInactivos] = useState(false)
  const [formulario, setFormulario] = useState(null)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState('')
  const nombres = NOMBRES_CATALOGO[pestana]
  // Los niveles se identifican por su sigla (no tienen nombre).
  const texto = item => pestana === 'niveles' ? item.codigo : item.nombre
  const buscado = normalizar(busqueda)
  const filtrar = filtro => event => setFiltros(actual => ({ ...actual, [filtro]: event.target.value }))
  const filtrados = pestana === 'puestos' ? filtrarPuestos(datos?.puestos, { busqueda, verInactivos, ...filtros })
    : pestana === 'unidades' ? filtrarUnidades(datos?.unidades, datos?.puestos, { busqueda, verInactivos, ...filtros })
      : (datos?.[pestana] || []).filter(item => (verInactivos || item.activo !== false) && (!buscado || normalizar(`${texto(item)} ${item.codigo}`).includes(buscado)))
  const lista = [...filtrados]
    .sort((a, b) => (a.activo === false) - (b.activo === false) || (pestana === 'niveles'
      ? `${a.regimen_normativo_id}${a.grupo_ocupacional}`.localeCompare(`${b.regimen_normativo_id}${b.grupo_ocupacional}`) || a.orden - b.orden
      : texto(a).localeCompare(texto(b), 'es')))
  const inactivos = datos ? datos[pestana].filter(item => item.activo === false).length : 0

  function cambiarPestana(id) {
    setPestana(id)
    setFormulario(null)
    setBusqueda('')
    setFiltros({})
    setAviso('')
    setError('')
  }
  async function alternarActivo(item) {
    setOcupado(item.id)
    setAviso('')
    setError('')
    try {
      await actualizarElementoCatalogo(pestana, item.id, { activo: item.activo === false })
      setAviso(item.activo === false ? `«${texto(item)}» vuelve a estar disponible.` : `«${texto(item)}» quedó desactivado. Los vínculos que ya lo usan lo conservan.`)
      consulta.retry()
    } catch (fallo) {
      setError(apiErrorMessage(fallo))
    } finally {
      setOcupado('')
    }
  }

  return <section aria-label={titulo} className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 className="font-semibold text-slate-800">{titulo}</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">{descripcion}</p>
      </div>
      {puedeEditar && !formulario && pestana !== 'tipos_vinculo' && <button type="button" onClick={() => setFormulario({ registro: null })} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white">+ {nombres.nuevo}</button>}
    </div>

    {pestanas.length > 1 && <div role="tablist" aria-label="Catálogo" className="mt-6 flex flex-wrap gap-2">
      {pestanas.map(item => <button key={item.id} id={`catalogo-${item.id}`} type="button" role="tab" aria-selected={pestana === item.id} onClick={() => cambiarPestana(item.id)}
        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${pestana === item.id ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
        {item.titulo}{datos && <span className={`ml-1.5 tabular-nums ${pestana === item.id ? 'text-teal-100' : 'text-slate-400'}`}>{datos[item.id].filter(e => e.activo !== false).length}</span>}
      </button>)}
    </div>}

    {pestana === 'niveles' && <div role="note" className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
      <p className="max-w-3xl">Escala de niveles del personal administrativo por ley y grupo ocupacional, del nivel de ingreso al máximo. Debe coincidir con la resolución de cada servidor y con el PAP de la entidad. CAS (D.L. 1057) no tiene nivel de carrera. Una ley sin escala registrada deja el campo vacío al registrar personal.</p>
    </div>}
    {pestana === 'tipos_vinculo' && <div role="note" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
      <p className="max-w-2xl">Los tres tipos vienen de la directiva y de ellos depende qué documentos se exigen: su nombre no cambia, pero puedes editar su descripción. Para agregar otro tipo (por ejemplo, suplencia o encargatura), créalo como modalidad dentro de uno de ellos.</p>
      {puedeEditar && <button type="button" onClick={() => { cambiarPestana('modalidades'); setFormulario({ registro: null }) }} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white">+ Nueva modalidad</button>}
    </div>}
    {!puedeEditar && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Puedes consultar los catálogos. Para crearlos o corregirlos se necesita el permiso «catalogos.gestionar».</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-teal-50 p-3 text-sm text-teal-800">{aviso}</p>}
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {consulta.error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">No se pudieron cargar los catálogos. <button type="button" className="underline" onClick={consulta.retry}>Reintentar</button></p>}

    {/* «Nuevo» y «Editar» se abren en un panel encima de la página, sin ocupar espacio en la lista. */}
    {formulario && datos && <PanelCatalogo titulo={formulario.registro ? nombres.editar : nombres.nuevo} onCerrar={() => setFormulario(null)}>
      <FormularioCatalogo key={`${pestana}-${formulario.registro?.id || 'nuevo'}`} catalogo={pestana} registro={formulario.registro} opciones={datos}
        onCancel={() => setFormulario(null)}
        onGuardado={item => { setFormulario(null); setAviso(formulario.registro ? `Se guardaron los cambios de «${texto(item)}».` : pestana === 'niveles' ? `Se agregó el nivel «${item.codigo}» a la escala.` : `Se creó «${texto(item)}» con el código ${item.codigo}.`); consulta.retry() }} />
    </PanelCatalogo>}

    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <label className="min-w-0 flex-1 sm:max-w-sm" role="search">
        <span className="sr-only">Buscar en {PESTANAS.find(p => p.id === pestana).titulo.toLowerCase()}</span>
        <input type="search" value={busqueda} onChange={event => setBusqueda(event.target.value)} placeholder="Buscar por nombre o código"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-teal-600" />
      </label>
      {datos && (pestana === 'puestos' || pestana === 'unidades') && <div className="flex flex-wrap items-center gap-2">
        {/* El grupo es del puesto; en unidades muestra las que tienen puestos activos de ese grupo. */}
        <label><span className="sr-only">Grupo ocupacional</span><select className={filtroSelect} value={filtros.grupo || ''} onChange={filtrar('grupo')}>
          <option value="">Todos los grupos</option>
          {Object.entries(nombreGrupo).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
        </select></label>
        {pestana === 'puestos' && <>
          <label><span className="sr-only">Tipo de personal</span><select className={filtroSelect} value={filtros.tipoPersonal || ''} onChange={filtrar('tipoPersonal')}>
            <option value="">Todo el personal</option>
            {Object.entries(tiposPersonal).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
          </select></label>
          <label><span className="sr-only">Unidad orgánica</span><select className={`${filtroSelect} max-w-56`} value={filtros.unidad || ''} onChange={filtrar('unidad')}>
            <option value="">Todas las unidades</option>
            {[...datos.unidades].filter(u => u.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </select></label>
        </>}
        {pestana === 'unidades' && <label><span className="sr-only">Tipo de unidad</span><select className={filtroSelect} value={filtros.tipo || ''} onChange={filtrar('tipo')}>
          <option value="">Todos los tipos</option>
          {Object.entries(datos.tipos_unidad || {}).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
        </select></label>}
      </div>}
      {inactivos > 0 && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" className="size-4 accent-teal-700" checked={verInactivos} onChange={event => setVerInactivos(event.target.checked)} />Mostrar desactivados ({inactivos})</label>}
    </div>

    {!datos && !consulta.error && <p role="status" className="mt-4 text-sm text-slate-500">Cargando catálogos…</p>}
    {datos && <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[640px] text-left text-sm" aria-labelledby={`catalogo-${pestana}`}>
        <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">{pestana === 'niveles' ? 'Sigla' : 'Nombre'}</th>
            {columnas(pestana, datos).map(([encabezado]) => <th key={encabezado} scope="col" className="px-4 py-2.5 font-semibold">{encabezado}</th>)}
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Personas</th>
            {puedeEditar && <th scope="col" className="px-4 py-2.5"><span className="sr-only">Acciones</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lista.length === 0 && <tr><td colSpan={10} className="px-4 py-6 text-center text-sm text-slate-500">
            {busqueda || Object.values(filtros).some(Boolean) ? 'No hay resultados con esa búsqueda o esos filtros.' : `Todavía no hay ${PESTANAS.find(p => p.id === pestana).titulo.toLowerCase()}.${puedeEditar ? ' Créalos aquí o desde el registro de personal.' : ''}`}
          </td></tr>}
          {lista.map(item => <tr key={item.id} className={item.activo === false ? 'bg-slate-50/70 text-slate-400' : 'text-slate-700'}>
            <th scope="row" className="px-4 py-3 font-medium">
              <span className={item.activo === false ? '' : 'text-slate-800'}>{texto(item)}</span>
              {pestana === 'niveles'
                ? <span className="block text-xs font-normal text-slate-500">{item.nombre || 'Sin nombre'}{item.activo === false ? ' · desactivado' : ''}</span>
                : <span className="block text-xs font-normal tabular-nums text-slate-400">{item.codigo}{item.activo === false ? ' · desactivado' : ''}</span>}
            </th>
            {columnas(pestana, datos).map(([encabezado, valor]) => <td key={encabezado} className="px-4 py-3 text-xs">{valor(item)}</td>)}
            <td className="px-4 py-3 text-right tabular-nums">{item.personas}</td>
            {puedeEditar && <td className="px-4 py-3"><div className="flex justify-end gap-2">
              {item.activo !== false && <button type="button" className={boton} onClick={() => setFormulario({ registro: item })} aria-label={`Editar ${texto(item)}`}>Editar</button>}
              {pestana !== 'tipos_vinculo' && <button type="button" className={boton} disabled={ocupado === item.id} onClick={() => alternarActivo(item)}>{item.activo === false ? 'Reactivar' : 'Desactivar'}</button>}
            </div></td>}
          </tr>)}
        </tbody>
      </table>
    </div>}
  </section>
}
