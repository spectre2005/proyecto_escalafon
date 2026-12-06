<?php

namespace Database\Seeders;

use App\Models\UnidadOrganica;
use Illuminate\Database\Seeder;

class UnidadOrganicaSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment(['local', 'testing'])) {
            return;
        }

        /** Organigrama de ejemplo de una universidad pública (solo local y pruebas; cada institución carga el suyo). */
        $units = [
            ['UO-AU', 'Asamblea Universitaria', 'gobierno'],
            ['UO-CU', 'Consejo Universitario', 'gobierno'],
            ['UO-RECT', 'Rectorado', 'alta_direccion'],
            ['UO-VA', 'Vicerrectorado Académico', 'alta_direccion'],
            ['UO-VI', 'Vicerrectorado de Investigación', 'alta_direccion'],
            ['UO-CPF', 'Comisión Permanente de Fiscalización', 'especial'],
            ['UO-OCI', 'Órgano de Control Institucional', 'control'],
            ['UO-TH', 'Tribunal de Honor', 'especial'],
            ['UO-DU', 'Defensoría Universitaria', 'especial'],
            ['UO-DSA', 'Dirección de Servicios Académicos', 'direccion'],
            ['UO-DA', 'Dirección de Admisión', 'direccion'],
            ['UO-DBU', 'Dirección de Bienestar Universitario', 'direccion'],
            ['UO-DRS', 'Dirección de Responsabilidad Social', 'direccion'],
            ['UO-DI', 'Dirección de Interculturalidad', 'direccion'],
            ['UO-USEE', 'Unidad de Servicios Educativos de Extensión', 'unidad'],
            ['UO-DPBS', 'Dirección de Producción de Bienes y Servicios', 'direccion'],
            ['UO-DIE', 'Dirección de Incubadora de Empresas', 'direccion'],
            ['UO-DITT', 'Dirección de Innovación y Transferencia Tecnológica', 'direccion'],
            ['UO-DII', 'Dirección de Institutos e Investigación', 'direccion'],
            ['UO-OTI', 'Oficina de Tecnologías de la Información', 'oficina'],
            ['UO-DGA', 'Dirección General de Administración', 'direccion'],
            ['UO-SG', 'Secretaría General', 'secretaria'],
            ['UO-URH', 'Unidad de Recursos Humanos', 'unidad'],
            ['UO-UEI', 'Unidad Ejecutora de Inversiones', 'unidad'],
            ['UO-UA', 'Unidad de Abastecimiento', 'unidad'],
            ['UO-USG', 'Unidad de Servicios Generales', 'unidad'],
            ['UO-UC', 'Unidad de Contabilidad', 'unidad'],
            ['UO-UT', 'Unidad de Tesorería', 'unidad'],
            ['UO-UTDA', 'Unidad de Trámite Documentario y Archivo', 'unidad'],
            ['UO-UGT', 'Unidad de Grados y Títulos', 'unidad'],
            ['UO-OAJ', 'Oficina de Asesoría Jurídica', 'oficina'],
            ['UO-OPP', 'Oficina de Planeamiento y Presupuesto', 'oficina'],
            ['UO-OCRI', 'Oficina de Cooperación y Relaciones Internacionales', 'oficina'],
            ['UO-OGC', 'Oficina de Gestión de la Calidad', 'oficina'],
            ['UO-OCII', 'Oficina de Comunicación e Imagen Institucional', 'oficina'],
            ['UO-UPEMI', 'Unidad de Planeamiento, Estadística y Modernización Institucional', 'unidad'],
            ['UO-UP', 'Unidad de Presupuesto', 'unidad'],
            ['UO-UF', 'Unidad Formuladora', 'unidad'],
            ['UO-CF', 'Consejo de Facultad', 'gobierno'],
            ['UO-DEC', 'Decanato', 'alta_direccion'],
            ['UO-DAC', 'Departamento Académico', 'academico'],
            ['UO-EP', 'Escuela Profesional', 'academico'],
            ['UO-UI', 'Unidad de Investigación', 'unidad'],
            ['UO-UPG', 'Unidad de Posgrado', 'unidad'],
            ['UO-EPG', 'Escuela de Posgrado', 'academico'],
        ];
        foreach ($units as [$code, $name, $type]) {
            // Se respeta una unidad ya existente con ese código o ese nombre (bases locales cargadas con códigos
            // anteriores): no se duplica ni se cambia su nombre.
            if (UnidadOrganica::query()->where('codigo', $code)->orWhere('nombre', $name)->exists()) {
                continue;
            }
            UnidadOrganica::query()->create(['codigo' => $code, 'nombre' => $name, 'tipo' => $type, 'activo' => true]);
        }
    }
}
