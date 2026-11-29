import assert from 'node:assert/strict'
import test from 'node:test'
import { SIN_GRUPO, filasPuestos, filtrarPuestos, filtrarUnidades, gruposDeUnidad } from './catalogosFiltro.js'

const unidades = [
  { id: 'u1', codigo: 'UO-001', nombre: 'Oficina de Recursos Humanos', tipo: 'oficina', activo: true },
  { id: 'u2', codigo: 'UO-002', nombre: 'Facultad de Ingeniería', tipo: 'facultad', activo: true },
  { id: 'u3', codigo: 'UO-003', nombre: 'Unidad de Archivo', tipo: 'unidad', activo: false },
]
const puestos = [
  { id: 'p1', codigo: 'PU-001', nombre: 'Especialista en Escalafón', tipo_personal: 'administrativo', unidad_organica_id: 'u1', grupo_ocupacional: 'profesional', activo: true },
  { id: 'p2', codigo: 'PU-002', nombre: 'Técnico Administrativo', tipo_personal: 'administrativo', unidad_organica_id: 'u1', grupo_ocupacional: 'tecnico', activo: true },
  { id: 'p3', codigo: 'PU-003', nombre: 'Docente Principal', tipo_personal: 'docente', unidad_organica_id: 'u2', grupo_ocupacional: null, activo: true },
  { id: 'p4', codigo: 'PU-004', nombre: 'Auxiliar de Archivo', tipo_personal: 'administrativo', unidad_organica_id: 'u2', grupo_ocupacional: 'auxiliar', activo: false },
]
const ids = lista => lista.map(item => item.id)

test('sin filtros los puestos muestran solo los activos, y con la casilla también los desactivados', () => {
  assert.deepEqual(ids(filtrarPuestos(puestos)), ['p1', 'p2', 'p3'])
  assert.deepEqual(ids(filtrarPuestos(puestos, { verInactivos: true })), ['p1', 'p2', 'p3', 'p4'])
})

test('el grupo ocupacional filtra los puestos, y «sin grupo» trae los que no tienen uno', () => {
  assert.deepEqual(ids(filtrarPuestos(puestos, { grupo: 'profesional' })), ['p1'])
  assert.deepEqual(ids(filtrarPuestos(puestos, { grupo: 'tecnico' })), ['p2'])
  assert.deepEqual(ids(filtrarPuestos(puestos, { grupo: SIN_GRUPO })), ['p3'])
  assert.deepEqual(ids(filtrarPuestos(puestos, { grupo: 'auxiliar' })), [], 'el único auxiliar está desactivado')
  assert.deepEqual(ids(filtrarPuestos(puestos, { grupo: 'auxiliar', verInactivos: true })), ['p4'])
})

test('los filtros de puestos se combinan con el tipo de personal, la unidad y la búsqueda sin tildes', () => {
  assert.deepEqual(ids(filtrarPuestos(puestos, { tipoPersonal: 'administrativo', unidad: 'u1' })), ['p1', 'p2'])
  assert.deepEqual(ids(filtrarPuestos(puestos, { tipoPersonal: 'docente', grupo: 'profesional' })), [])
  assert.deepEqual(ids(filtrarPuestos(puestos, { busqueda: 'escalafon' })), ['p1'])
  assert.deepEqual(ids(filtrarPuestos(puestos, { busqueda: 'pu-002' })), ['p2'])
})

test('cada unidad cuenta sus puestos activos por grupo ocupacional', () => {
  assert.deepEqual(gruposDeUnidad(puestos, 'u1'), { profesional: 1, tecnico: 1 })
  assert.deepEqual(gruposDeUnidad(puestos, 'u2'), { [SIN_GRUPO]: 1 }, 'el auxiliar desactivado no cuenta')
  assert.deepEqual(gruposDeUnidad(puestos, 'u3'), {})
  assert.deepEqual(gruposDeUnidad(null, 'u1'), {})
})

test('el grupo ocupacional filtra las unidades que tienen puestos activos de ese grupo', () => {
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos)), ['u1', 'u2'])
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos, { grupo: 'profesional' })), ['u1'])
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos, { grupo: SIN_GRUPO })), ['u2'])
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos, { grupo: 'auxiliar', verInactivos: true })), [], 'un puesto desactivado no relaciona la unidad')
})

test('las unidades se filtran por tipo, búsqueda y estado', () => {
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos, { tipo: 'facultad' })), ['u2'])
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos, { busqueda: 'ingenieria' })), ['u2'])
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos, { busqueda: 'archivo' })), [])
  assert.deepEqual(ids(filtrarUnidades(unidades, puestos, { busqueda: 'archivo', verInactivos: true })), ['u3'])
})

const nombres = filas => filas.map(fila => fila.nombre)

test('como en el registro de personal, cada tipo muestra su catálogo y sus denominaciones sugeridas', () => {
  const administrativo = filasPuestos(puestos, 'administrativo')
  assert.deepEqual(ids(administrativo.catalogo), ['p1', 'p2'])
  assert.equal(administrativo.sugeridas.length, 12, '13 denominaciones menos «Técnico administrativo», que ya es p2')
  assert.ok(administrativo.sugeridas.every(fila => fila.origen === 'sugerida' && fila.tipo_personal === 'administrativo'))
  const docente = filasPuestos(puestos, 'docente')
  assert.deepEqual(ids(docente.catalogo), ['p3'])
  assert.equal(docente.sugeridas[0].nombre, 'Profesor ordinario principal')
  assert.ok(docente.sugeridas.every(fila => fila.grupos.length === 0), 'el grupo ocupacional es del personal administrativo')
})

test('una sugerida que ya está en el catálogo activo no se repite, sin distinguir mayúsculas ni tildes', () => {
  const conAnalista = [...puestos, { id: 'p5', codigo: 'PU-005', nombre: 'ANALISTA', tipo_personal: 'administrativo', unidad_organica_id: null, grupo_ocupacional: 'profesional', activo: true }]
  assert.ok(!nombres(filasPuestos(conAnalista, 'administrativo').sugeridas).includes('Analista'))
  assert.ok(!nombres(filasPuestos(puestos, 'administrativo').sugeridas).includes('Técnico administrativo'), 'p2 «Técnico Administrativo» la reemplaza')
  const quitado = conAnalista.map(p => p.id === 'p5' ? { ...p, activo: false } : p)
  assert.ok(!nombres(filasPuestos(quitado, 'administrativo').sugeridas).includes('Analista'), 'un puesto general desactivado la quita de las sugerencias')
  const deOtraUnidad = conAnalista.map(p => p.id === 'p5' ? { ...p, activo: false, unidad_organica_id: 'u1' } : p)
  assert.ok(nombres(filasPuestos(deOtraUnidad, 'administrativo').sugeridas).includes('Analista'), 'desactivarlo en una unidad no quita la sugerencia')
  assert.ok(nombres(filasPuestos(conAnalista, 'docente').sugeridas).length === 8, 'un puesto administrativo no oculta sugeridas docentes')
})

test('las sugeridas traen el grupo de su denominación y respetan el filtro de grupo y la búsqueda', () => {
  const especialista = filasPuestos(puestos, 'administrativo').sugeridas.find(fila => fila.nombre === 'Especialista')
  assert.deepEqual(especialista.grupos, ['profesional'])
  const tecnicos = filasPuestos(puestos, 'administrativo', { grupo: 'tecnico' })
  assert.deepEqual(ids(tecnicos.catalogo), ['p2'])
  assert.ok(nombres(tecnicos.sugeridas).includes('Secretario'), 'Secretario admite técnico y auxiliar')
  assert.ok(!nombres(tecnicos.sugeridas).includes('Analista'))
  assert.deepEqual(nombres(filasPuestos(puestos, 'administrativo', { busqueda: 'biblioteca' }).sugeridas), ['Personal de biblioteca y archivo'])
  assert.deepEqual(filasPuestos(puestos, 'administrativo', { grupo: SIN_GRUPO }).sugeridas, [], 'toda sugerida administrativa tiene grupo')
})

test('con una unidad elegida solo se ven los puestos del catálogo de esa unidad', () => {
  const deRrhh = filasPuestos(puestos, 'administrativo', { unidad: 'u1' })
  assert.deepEqual(ids(deRrhh.catalogo), ['p1', 'p2'])
  assert.deepEqual(deRrhh.sugeridas, [])
})
