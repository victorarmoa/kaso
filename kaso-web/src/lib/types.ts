export type CaseStatus = "INGRESADO" | "EN_REVISION" | "EN_GESTION" | "CERRADO"
export type UrgencyLevel = "VENCIDO" | "HOY" | "MANANA" | "PROXIMOS_7" | "NORMAL"

export interface CaseData {
    id: string
    expediente: string
    caratula: string
    juzgado: string
    estado: CaseStatus
    urgencia: UrgencyLevel
    asignado?: string
    lastUpdate: string
    proximoPlazo?: string  // ISO date string YYYY-MM-DD
    fechaIngreso?: string
    ultimaActualizacion?: string
    datosExtraidos?: Array<{
        campo: string
        valor: string
        confirmado: boolean
    }>
    extractionError?: string
    extractedSchemaVersion?: string
    analisisJuridico?: {
        llmProvider?: string
        llmModel?: string
        tipoResolucion?: "DECRETO" | "AUTO"
        resumen?: string
        implicaAccion?: boolean
        urgencia?: "ALTA" | "MEDIA" | "BAJA"
        plazoDetectado?: string | null
        riesgoProcesal?: "ALTO" | "MEDIO" | "BAJO"
        recomendacion?: string
        requiereRevisionManual?: boolean
        llmError?: string | null
    }
    plazos?: Array<{
        id: string
        tipo: string
        fecha: string
        descripcion: string
        evidencia?: string
    }>
    historial?: Array<{
        accion: string
        fecha: string
        usuario: string
    }>
}

export interface Notification {
    id: string
    type?: "vencimiento" | "movimiento" | "asignacion"
    tipo?: "plazo" | "asignacion" | "estado" | "sistema"
    title?: string
    message?: string
    mensaje?: string
    date?: string
    fecha?: string
    leida: boolean
    caseId?: string
    casoId?: string
}
