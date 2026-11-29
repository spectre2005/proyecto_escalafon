import { normalizar } from '../legajos/config/catalogosVinculo.js'
import { denominacionesQuitadas, gruposDenominacion, sugerenciasPuesto } from '../legajos/config/puestosSugeridos.js'

// Filtros de los paneles «Unidades orgánicas» y «Puestos» de Configuración. El grupo ocupacional es del puesto; una
// unidad se relaciona con un grupo por los puestos activos que dependen de ella.

/** Valor del filtro para los puestos sin grupo ocupacional (los docentes y los administrativos aún sin clasificar). */
export const SIN_GRUPO = 'sin_grupo'

const coincideGrupo = (puesto, grupo) => !grupo || (grupo === SIN_GRUPO ? !puesto.grupo_ocupacional : puesto.grupo_ocupacional === grupo)
const coincideTexto = (item, buscado) => !buscado || normalizar(`${item.nombre} ${item.codigo}`).includes(buscado)
const activoSiCorresponde = (item, verInactivos) => verInactivos || item.activo !== false

/** Puestos que cumplen la búsqueda y los filtros de grupo ocupacional, tipo de personal y unidad. */
export function filtrarPuestos(puestos, { busqueda = '', grupo = '', tipoPersonal = '', unidad = '', verInactivos = false } = {}) {
  const buscado = normalizar(busqueda)
  return (puestos || []).filter(puesto => activoSiCorresponde(puesto, verInactivos) && coincideTexto(puesto, buscado) && coincideGrupo(puesto, grupo)
    && (!tipoPersonal || puesto.tipo_personal === tipoPersonal) && (!unidad || puesto.unidad_organica_id === unidad))
}

/** Cuántos puestos activos de cada grupo ocupacional tiene la unidad: { profesional: 2, sin_grupo: 1 }. */
export function gruposDeUnidad(puestos, unidadId) {
  return (puestos || []).filter(puesto => puesto.activo !== false && puesto.unidad_organica_id === unidadId)
    .reduce((cuenta, puesto) => {
      const clave = puesto.grupo_ocupacional || SIN_GRUPO
      return { ...cuenta, [clave]: (cuenta[clave] || 0) + 1 }
    }, {})
}

/**
 * Lo que el registro de personal ofrece en «Puesto» para un tipo de personal: los puestos del catálogo y las
 * denominaciones sugeridas que aún no están en él (mismo nombre sin distinguir mayúsculas ni tildes) ni fueron quitadas
 * (denominacionesQuitadas). Las sugeridas no tienen unidad: con una unidad elegida no se muestran. Su grupo ocupacional
 * es el de la denominación (puestosSugeridos).
 */
export function filasPuestos(puestos, tipoPersonal, { busqueda = '', grupo = '', unidad = '', verInactivos = false } = {}) {
  const catalogo = filtrarPuestos(puestos, { busqueda, grupo, unidad, verInactivos, tipoPersonal })
  const enCatalogo = new Set([...(puestos || []).filter(p => p.tipo_personal === tipoPersonal && p.activo !== false).map(p => normalizar(p.nombre)),
    ...denominacionesQuitadas(puestos, tipoPersonal)])
  const buscado = normalizar(busqueda)
  const sugeridas = unidad ? [] : sugerenciasPuesto(tipoPersonal).filter(nombre => !enCatalogo.has(normalizar(nombre)))
    .map(nombre => ({ id: `sugerida:${nombre}`, origen: 'sugerida', nombre, tipo_personal: tipoPersonal, grupos: tipoPersonal === 'administrativo' ? gruposDenominacion(nombre) || [] : [] }))
    .filter(fila => (!buscado || normalizar(fila.nombre).includes(buscado)) && (!grupo || (grupo === SIN_GRUPO ? fila.grupos.length === 0 : fila.grupos.includes(grupo))))
  return { catalogo, sugeridas }
}

/** Unidades que cumplen la búsqueda, el tipo y, con un grupo elegido, tienen al menos un puesto activo de ese grupo. */
export function filtrarUnidades(unidades, puestos, { busqueda = '', grupo = '', tipo = '', verInactivos = false } = {}) {
  const buscado = normalizar(busqueda)
  return (unidades || []).filter(unidad => activoSiCorresponde(unidad, verInactivos) && coincideTexto(unidad, buscado) && (!tipo || unidad.tipo === tipo)
    && (!grupo || (gruposDeUnidad(puestos, unidad.id)[grupo] || 0) > 0))
}
