import { useState } from 'react'
import { aplicarModalidad, aplicarPuesto, CON_PROCESO, modalidadElegida, modalidadesDe, normalizar, notaCompletado, opcionesUnidad, procesosDe, puestosDe } from '../../config/catalogosVinculo'
import { denominacionesQuitadas, sugerenciasPuesto } from '../../config/puestosSugeridos'
import Campo from '../seccion01/Campo'
import { hoy } from '../seccion01/useGuardar'

// Campos del vínculo que usan los catálogos, como listas en cascada (unidad → puesto, tipo → modalidad). Solo se elige de
// lo que hay: desde el 18/11/2026 no se crean unidades, puestos, modalidades ni procesos desde los formularios (decisión
// del equipo). Lo ya guardado que no está en la lista (p. ej. un puesto escrito a mano antes) se conserva como opción.
// Los comparten el registro manual de personal y la sección 02.

const aplicarCambios = (poner, cambios) => Object.entries(cambios).forEach(([clave, valor]) => poner(clave)(valor))
const Nota = ({ texto }) => texto ? <p role="status" className="col-span-full rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">{texto}</p> : null

/**
 * Unidad orgánica (opcional, como en el backend): lista con la jerarquía. Cambiarla quita un puesto de otra unidad.
 * Sin unidad, el puesto se elige de los generales y las denominaciones sugeridas.
 */
export function CampoUnidadOrganica({ draft, poner, errors, opciones, nombre = 'vinculo' }) {
  const unidades = opcionesUnidad(opciones?.unidades, draft.unidad_organica_id)
  function elegir(id) {
    poner('unidad_organica_id')(id)
    const puesto = (opciones?.puestos || []).find(p => p.id === draft.puesto_id)
    if (puesto?.unidad_organica_id && puesto.unidad_organica_id !== id) aplicarCambios(poner, { puesto_id: '', nombre_puesto: '' })
  }
  return <>
    <Campo label="Unidad orgánica" error={errors.unidad_organica_id}>
      <select name={`${nombre}-unidad`} value={draft.unidad_organica_id || ''} disabled={!opciones || !unidades.length} onChange={event => elegir(event.target.value)}>
        <option value="">{!opciones ? 'Cargando unidades…' : !unidades.length ? 'No hay unidades registradas' : 'Sin unidad (opcional)'}</option>
        {unidades.map(u => <option key={u.id} value={u.id}>{u.ruta.join(' › ')}</option>)}
      </select>
    </Campo>
  </>
}

/**
 * Puesto, en cascada con la unidad: primero los puestos de esa unidad, luego los generales y las denominaciones
 * sugeridas. Al elegir uno del catálogo se proponen sus condiciones.
 */
export function CampoPuestoCatalogo({ draft, poner, errors, opciones, tipoPersonal, nombre = 'vinculo' }) {
  const [nota, setNota] = useState('')
  const unidad = draft.unidad_organica_id
  // Lista completa del tipo de personal: el puesto no se filtra por grupo; es el grupo el que se limita al puesto (CamposDatosPuesto).
  const catalogo = puestosDe((opciones?.puestos || []).filter(p => p.activo !== false || p.id === draft.puesto_id), tipoPersonal, unidad)
  const deUnidad = catalogo.filter(p => unidad && p.unidad_organica_id === unidad)
  const generales = catalogo.filter(p => !p.unidad_organica_id)
  // Una denominación sugerida se oculta si el mismo puesto se ofrece en la lista (de esta unidad o general), sin
  // distinguir mayúsculas ni tildes, o si la institución la quitó en Configuración; un puesto de otra unidad no la reemplaza.
  const enCatalogo = new Set([...deUnidad, ...generales].map(p => normalizar(p.nombre)))
  denominacionesQuitadas(opciones?.puestos, tipoPersonal).forEach(nombre => enCatalogo.add(nombre))
  const sugeridos = sugerenciasPuesto(tipoPersonal).filter(texto => !enCatalogo.has(normalizar(texto)))
  // Un puesto ya registrado que no está en las listas (escrito a mano o de otra unidad) se conserva como opción.
  const enLista = [...deUnidad, ...generales].some(p => p.id === draft.puesto_id)
  const valor = draft.puesto_id && enLista ? draft.puesto_id : draft.nombre_puesto ? `texto:${draft.nombre_puesto}` : ''
  const propio = valor.startsWith('texto:') && !sugeridos.includes(draft.nombre_puesto) ? draft.nombre_puesto : ''

  function elegirDelCatalogo(puesto) {
    const { draft: siguiente, completados } = aplicarPuesto(draft, puesto)
    aplicarCambios(poner, Object.fromEntries(['puesto_id', 'nombre_puesto', 'obligado_djbr', 'exige_colegiatura', 'tiene_periodo_prueba'].map(clave => [clave, siguiente[clave]])))
    setNota(notaCompletado('el puesto', completados))
  }
  function elegir(elegido) {
    setNota('')
    if (elegido.startsWith('texto:')) return aplicarCambios(poner, { puesto_id: '', nombre_puesto: elegido.slice(6) })
    if (!elegido) return aplicarCambios(poner, { puesto_id: '', nombre_puesto: '' })
    elegirDelCatalogo((opciones?.puestos || []).find(p => p.id === elegido))
  }
  return <>
    <Campo label="Puesto" required error={errors.nombre_puesto || errors.puesto_id}>
      <select name={`${nombre}-puesto`} required value={valor} disabled={!tipoPersonal || !opciones} onChange={event => elegir(event.target.value)}>
        <option value="">{!tipoPersonal ? 'Primero elige el tipo de personal' : 'Seleccionar puesto'}</option>
        {propio && <option value={valor}>{propio}</option>}
        {deUnidad.length > 0 && <optgroup label="Puestos de esta unidad">{deUnidad.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</optgroup>}
        {generales.length > 0 && <optgroup label="Puestos generales">{generales.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</optgroup>}
        {sugeridos.length > 0 && <optgroup label="Denominaciones sugeridas">{sugeridos.map(s => <option key={s} value={`texto:${s}`}>{s}</option>)}</optgroup>}
      </select>
    </Campo>
    <Nota texto={nota} />
  </>
}

/** Modalidad dentro del tipo de vínculo elegido (p. ej. CAS en plazo determinado). */
export function CampoModalidad({ draft, poner, errors, opciones, tipoPersonal, nombre = 'vinculo' }) {
  const [nota, setNota] = useState('')
  const lista = modalidadesDe(opciones?.modalidades, draft.regimen_laboral, tipoPersonal, draft.regimen_normativo_id).filter(m => m.activo !== false || m.id === draft.modalidad_vinculo_id)
  const elegida = modalidadElegida(opciones, draft)
  // La guardada que ya no corresponde (registros anteriores) se sigue viendo, marcada, en lugar de aparentar «Sin modalidad».
  const guardada = elegida && !lista.some(m => m.id === elegida.id) ? elegida : null
  function elegir(modalidad) {
    const { draft: siguiente, completados } = aplicarModalidad(draft, modalidad)
    aplicarCambios(poner, { modalidad_vinculo_id: siguiente.modalidad_vinculo_id, tiene_periodo_prueba: siguiente.tiene_periodo_prueba })
    setNota(notaCompletado('la modalidad', completados))
  }
  return <>
    <Campo label="Modalidad" error={errors.modalidad_vinculo_id}>
      <select name={`${nombre}-modalidad`} value={draft.modalidad_vinculo_id || ''} disabled={!draft.regimen_laboral || !opciones}
        onChange={event => elegir(lista.find(m => m.id === event.target.value) || null)}>
        <option value="">{draft.regimen_laboral ? 'Sin modalidad' : 'Primero elige el tipo de vínculo'}</option>
        {guardada && <option value={guardada.id}>{guardada.nombre} (no corresponde: elige otra)</option>}
        {lista.map(m => <option key={m.id} value={m.id}>{m.nombre}{m.activo === false ? ' (desactivada)' : ''}</option>)}
      </select>
    </Campo>
    <Nota texto={nota} />
  </>
}

/** Proceso de selección (proceso CAS, concurso público, concurso docente…) y la fecha de su resultado. */
export function CampoProcesoSeleccion({ draft, poner, errors, opciones, tipoPersonal = draft.tipo_personal, nombre = 'vinculo' }) {
  // Solo los del tipo de personal y la ley del vínculo; el ya guardado se conserva aunque no corresponda (registros anteriores).
  const procesos = (opciones?.procesos || []).filter(p => p.id === draft.tipo_proceso_seleccion_id
    || (p.activo !== false && procesosDe([p], tipoPersonal, draft.regimen_normativo_id).length))
  // Un proceso escrito a mano antes de existir el catálogo se conserva como opción.
  const anterior = !draft.tipo_proceso_seleccion_id && draft.proceso_seleccion ? draft.proceso_seleccion : ''
  const valor = draft.tipo_proceso_seleccion_id || (anterior ? 'anterior' : '')
  function elegir(id) {
    if (id === 'anterior') return
    const proceso = procesos.find(p => p.id === id)
    aplicarCambios(poner, { tipo_proceso_seleccion_id: id, proceso_seleccion: proceso?.nombre || '' })
  }
  return <>
    <Campo label="Proceso de selección" error={errors.tipo_proceso_seleccion_id || errors.proceso_seleccion}>
      <select name={`${nombre}-proceso`} value={valor} disabled={!opciones} onChange={event => elegir(event.target.value)}>
        <option value="">Seleccionar proceso de selección</option>
        {anterior && <option value="anterior">{anterior} (registrado antes)</option>}
        {procesos.map(p => <option key={p.id} value={p.id}>{p.nombre}{p.activo === false ? ' (desactivado)' : ''}</option>)}
      </select>
    </Campo>
    <Campo label="Fecha del resultado" error={errors.fecha_resultado_seleccion}><input name={`${nombre}-resultado`} type="date" max={hoy()} value={draft.fecha_resultado_seleccion || ''} onChange={event => poner('fecha_resultado_seleccion')(event.target.value)} /></Campo>
  </>
}

/**
 * Ingreso del vínculo. Carrera y plazo determinado: proceso de selección y fecha del resultado. Designado: no pasa por
 * concurso; ingresa con su resolución de designación. En todos, la fecha de emisión. El número de registro es el del
 * legajo (uno por legajo): numeroLegajo es el del legajo abierto o, en el registro de personal, el que se asignará.
 */
export function CamposIngreso({ draft, poner, errors, opciones, tipoPersonal, nuevo = true, numeroLegajo = '', nombre = 'vinculo' }) {
  const regimen = draft.regimen_laboral
  return <>
    {!regimen && <p className="col-span-full text-xs text-slate-500">Elige primero el tipo de vínculo: un designado no pasa por proceso de selección.</p>}
    {regimen === 'designado' && <p role="note" className="col-span-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
      Un designado en cargo de confianza no pasa por concurso: ingresa con su resolución de designación.</p>}
    {CON_PROCESO.includes(regimen) && <CampoProcesoSeleccion draft={draft} poner={poner} errors={errors} opciones={opciones} tipoPersonal={tipoPersonal || draft.tipo_personal} nombre={nombre} />}
    {numeroLegajo && <div className="grid min-w-0 content-start gap-1">
      <Campo label="N.° de legajo"><input name={`${nombre}-legajo`} value={numeroLegajo} readOnly className="bg-slate-50 font-semibold tabular-nums text-slate-700" /></Campo>
      <small className="text-xs font-normal text-slate-500">{nuevo ? 'Se asigna al registrar a la persona. Es uno por legajo.' : 'Número del legajo de la persona: todos sus vínculos lo comparten.'}</small>
    </div>}
    {!nuevo && draft.numero_documento_vinculo && <Campo label="N.° de documento (registrado antes)"><input value={draft.numero_documento_vinculo} readOnly className="bg-slate-50 text-slate-600" /></Campo>}
    <Campo label="Fecha de emisión" error={errors.documento_vinculo_fecha}><input name={`${nombre}-emision`} type="date" max={hoy()} value={draft.documento_vinculo_fecha || ''} onChange={event => poner('documento_vinculo_fecha')(event.target.value)} /></Campo>
  </>
}
