import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";

import { obtenerIdAlumnoPorUsuario } from "../services/auth.service";

import {
  inscribirseGrupo,
  eliminarInscripcion,
  obtenerGruposAlumno,
  obtenerGruposDisponibles,
  type Grupo,
} from "../services/grupos.service";

import {
  obtenerAsistencias,
  type Asistencia,
} from "../services/asistencia.service";

import {
  obtenerCuotasAlumno,
  verificarAccesoAlumno,
  crearPago,
  type Cuota,
} from "../services/cuotas-pagos.service";

import {
  obtenerBoletinesAlumno,
  type Boletin,
} from "../services/botelines.service";

import {
  crearPersonaAutorizada,
  obtenerPersonasAutorizadas,
  obtenerHistorialRetiros,
  registrarRetiro,
  obtenerPlanillaRetiro,
  type PersonaAutorizada,
  type RetiroMenor,
  type PlanillaRetiro,
} from "../services/retiro-menores.service";

import "./AlumnoDashboard.css";

// =====================================================
// TIPOS AUXILIARES
// =====================================================

type UsuarioGuardado = {
  id_usuario?: number | string;
  idUsuario?: number | string;
  id?: number | string;
  nombre?: string;
  apellido?: string;
  username?: string;
  email?: string;
  dni?: string;
};

type ErrorBackend = {
  response?: {
    data?: {
      message?: unknown;
      error?: unknown;
      errors?: unknown;
    };
  };
  message?: unknown;
};

type EstadoAccesoAlumno = {
  puedeAcceder: boolean;
  motivo?: string | null;
  mensaje?: string | null;
};

type FormularioPlanillaRetiro = {
  id_autorizada: number;
  nombre_autorizado: string;
  apellido_autorizado: string;
  dni_autorizado: string;
  parentesco: string;
  id_profesor: number;
  nombre_profesor: string;
  fecha_hora: string;
  dni_alumno: string;
  observaciones: string;
};

type FormularioNuevaPersonaAutorizada = {
  nombre: string;
  apellido: string;
  dni: string;
  parentesco: string;
  telefono: string;
};

// =====================================================
// FUNCIONES AUXILIARES
// =====================================================

function obtenerUsuarioGuardado(): UsuarioGuardado | null {
  try {
    const usuarioGuardado = localStorage.getItem("usuario");

    if (!usuarioGuardado) return null;

    const usuario: unknown = JSON.parse(usuarioGuardado);

    if (
      typeof usuario !== "object" ||
      usuario === null ||
      Array.isArray(usuario)
    ) {
      return null;
    }

    return usuario as UsuarioGuardado;
  } catch (error) {
    console.error("Error leyendo usuario:", error);
    return null;
  }
}

function obtenerMensajeError(
  error: unknown,
  mensajePredeterminado: string
): string {
  const errorBackend = error as ErrorBackend | null;
  const datos = errorBackend?.response?.data;

  const formatearMensaje = (mensaje: unknown): string | null => {
    if (typeof mensaje === "string" && mensaje.trim()) {
      return mensaje.trim();
    }

    if (typeof mensaje === "number") {
      return String(mensaje);
    }

    if (Array.isArray(mensaje)) {
      const mensajes = mensaje
        .map(formatearMensaje)
        .filter((item): item is string => Boolean(item));

      return mensajes.length > 0
        ? [...new Set(mensajes)].join("\n")
        : null;
    }

    if (typeof mensaje === "object" && mensaje !== null) {
      const objeto = mensaje as Record<string, unknown>;

      return formatearMensaje(
        objeto.message ??
        objeto.mensaje ??
        objeto.error ??
        objeto.errors
      );
    }

    return null;
  };

  return (
    formatearMensaje(datos?.message) ??
    formatearMensaje(datos?.errors) ??
    formatearMensaje(datos?.error) ??
    formatearMensaje(errorBackend?.message) ??
    mensajePredeterminado
  );
}

function obtenerIdValido(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") {
    return null;
  }

  const id = Number(valor);

  return Number.isInteger(id) && id > 0 ? id : null;
}

function obtenerFechaHoraLocalInput(): string {
  const ahora = new Date();
  const offset = ahora.getTimezoneOffset() * 60000;
  return new Date(ahora.getTime() - offset).toISOString().slice(0, 16);
}

// =====================================================
// FORMATEO DE FECHAS
// =====================================================

function formatearFecha(fecha?: string | null): string {
  if (!fecha) return "-";

  const normalizada = String(fecha).slice(0, 10);
  const date = new Date(`${normalizada}T12:00:00`);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("es-AR");
}

function formatearFechaHora(fecha?: string | null): string {
  if (!fecha) return "-";

  const date = new Date(fecha);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("es-AR");
}

function formatearMoneda(
  monto?: number | string | null
): string {
  if (monto === null || monto === undefined || monto === "") {
    return "-";
  }

  const numero = Number(monto);

  if (!Number.isFinite(numero)) return "-";

  return numero.toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

// =====================================================
// FORMATEAR PERÍODO DE CUOTA
// =====================================================

function obtenerMensajeCuota(cuota: Cuota): string {
  const mesAnio = cuota.mes_anio?.trim();

  if (mesAnio) {
    const coincidencia = mesAnio.match(/^(\d{1,2})\/(\d{4})$/);

    if (coincidencia) {
      const mes = Number(coincidencia[1]);
      const anio = Number(coincidencia[2]);

      if (mes >= 1 && mes <= 12) {
        return new Date(anio, mes - 1, 1)
          .toLocaleDateString("es-AR", {
            month: "long",
            year: "numeric",
          });
      }
    }

    return mesAnio;
  }

  if (cuota.periodo) {
    const fecha = new Date(
      `${String(cuota.periodo).slice(0, 10)}T12:00:00`
    );

    if (!Number.isNaN(fecha.getTime())) {
      return fecha.toLocaleDateString("es-AR", {
        month: "long",
        year: "numeric",
      });
    }

    return cuota.periodo;
  }

  if (cuota.mes && cuota.anio) {
    return new Date(cuota.anio, cuota.mes - 1, 1)
      .toLocaleDateString("es-AR", {
        month: "long",
        year: "numeric",
      });
  }

  return "Cuota mensual";
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function AlumnoDashboard() {
  const navigate = useNavigate();

  // =====================================================
  // USUARIO
  // =====================================================

  const [usuario] = useState<UsuarioGuardado | null>(
    () => obtenerUsuarioGuardado()
  );

  // =====================================================
  // ALUMNO
  // =====================================================

  const [alumno, setAlumno] =
    useState<UsuarioGuardado | null>(null);

  const [idAlumno, setIdAlumno] =
    useState<number | null>(null);

  const [loadingAlumno, setLoadingAlumno] = useState(true);
  const [errorAlumno, setErrorAlumno] = useState("");

  // =====================================================
  // NAVEGACIÓN
  // =====================================================

  const [seccion, setSeccion] = useState("inicio");

  // =====================================================
  // GRUPOS
  // =====================================================

  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [gruposDisponibles, setGruposDisponibles] =
    useState<Grupo[]>([]);

  const [loadingGrupos, setLoadingGrupos] = useState(false);
  const [loadingGruposDisponibles, setLoadingGruposDisponibles] =
    useState(false);

  const [errorGrupos, setErrorGrupos] = useState("");
  const [errorGruposDisponibles, setErrorGruposDisponibles] =
    useState("");

  // =====================================================
  // INSCRIPCIONES
  // =====================================================

  const [inscribiendo, setInscribiendo] =
    useState<number | null>(null);

  const [eliminandoInscripcion, setEliminandoInscripcion] =
    useState<number | null>(null);

  const [mensajeInscripcion, setMensajeInscripcion] = useState("");

  // =====================================================
  // ASISTENCIAS
  // =====================================================

  const [asistencias, setAsistencias] =
    useState<Asistencia[]>([]);

  const [loadingAsistencias, setLoadingAsistencias] =
    useState(false);

  const [errorAsistencias, setErrorAsistencias] = useState("");

  // =====================================================
  // BOLETINES
  // =====================================================

  const [boletines, setBoletines] = useState<Boletin[]>([]);

  const [loadingBoletines, setLoadingBoletines] =
    useState(false);

  const [errorBoletines, setErrorBoletines] = useState("");

  // =====================================================
  // PERSONAS AUTORIZADAS
  // =====================================================

  const [personasAutorizadas, setPersonasAutorizadas] =
    useState<PersonaAutorizada[]>([]);

  const [loadingPersonasAutorizadas, setLoadingPersonasAutorizadas] =
    useState(false);

  const [errorPersonasAutorizadas, setErrorPersonasAutorizadas] =
    useState("");

  const [guardandoPersonaAutorizada, setGuardandoPersonaAutorizada] =
    useState(false);

  const [nuevaPersonaAutorizada, setNuevaPersonaAutorizada] =
    useState<FormularioNuevaPersonaAutorizada>({
      nombre: "",
      apellido: "",
      dni: "",
      parentesco: "",
      telefono: "",
    });

  // =====================================================
  // HISTORIAL DE RETIROS Y PLANILLA DE CONSTANCIA
  // =====================================================

  const [historialRetiros, setHistorialRetiros] =
    useState<RetiroMenor[]>([]);

  const [loadingRetiros, setLoadingRetiros] = useState(false);
  const [errorRetiros, setErrorRetiros] = useState("");

  const [registrandoRetiro, setRegistrandoRetiro] = useState(false);
  const [loadingPlanilla, setLoadingPlanilla] = useState(false);
  const [planillaSeleccionada, setPlanillaSeleccionada] =
    useState<PlanillaRetiro | null>(null);

  const [formularioPlanilla, setFormularioPlanilla] =
    useState<FormularioPlanillaRetiro>(() => ({
      id_autorizada: 0,
      nombre_autorizado: "",
      apellido_autorizado: "",
      dni_autorizado: "",
      parentesco: "",
      id_profesor: 0,
      nombre_profesor: "",
      fecha_hora: obtenerFechaHoraLocalInput(),
      dni_alumno: usuario?.dni ?? "",
      observaciones: "",
    }));

  // =====================================================
  // CUOTAS
  // =====================================================

  const [cuotas, setCuotas] = useState<Cuota[]>([]);

  const [loadingCuotas, setLoadingCuotas] = useState(false);
  const [errorCuotas, setErrorCuotas] = useState("");

  const [pagandoCuota, setPagandoCuota] =
    useState<number | null>(null);

  // =====================================================
  // ACCESO ACADÉMICO
  // =====================================================

  const [accesoPermitido, setAccesoPermitido] =
    useState<boolean | null>(null);

  const [loadingAcceso, setLoadingAcceso] = useState(true);
  const [errorAcceso, setErrorAcceso] = useState("");

  const [mensajeAcceso, setMensajeAcceso] = useState("");
  const [motivoAcceso, setMotivoAcceso] =
    useState<string | null>(null);

  // =====================================================
  // OBTENER ALUMNO
  // =====================================================

  useEffect(() => {
    let activo = true;

    const cargarAlumno = async () => {
      try {
        setLoadingAlumno(true);
        setErrorAlumno("");

        if (!usuario) {
          throw new Error(
            "No se encontró información válida del usuario. Iniciá sesión nuevamente."
          );
        }

        const idUsuario = obtenerIdValido(
          usuario.id_usuario ??
          usuario.idUsuario ??
          usuario.id
        );

        if (!idUsuario) {
          throw new Error(
            "No se pudo obtener un ID de usuario válido."
          );
        }

        const respuesta =
          await obtenerIdAlumnoPorUsuario(idUsuario);

        const idObtenido = obtenerIdValido(respuesta);

        if (!idObtenido) {
          throw new Error(
            "No se pudo obtener un ID de alumno válido."
          );
        }

        if (!activo) return;

        setIdAlumno(idObtenido);
        setAlumno(usuario);

      } catch (error: unknown) {
        console.error("Error obteniendo alumno:", error);

        if (activo) {
          setErrorAlumno(
            obtenerMensajeError(
              error,
              "No se pudo obtener la información del alumno."
            )
          );
        }

      } finally {
        if (activo) setLoadingAlumno(false);
      }
    };

    void cargarAlumno();

    return () => {
      activo = false;
    };
  }, [usuario]);

  // =====================================================
  // VERIFICAR ACCESO ACADÉMICO
  // =====================================================

  const cargarEstadoAcceso = async (): Promise<boolean | null> => {
    if (!idAlumno) return null;

    try {
      setLoadingAcceso(true);
      setErrorAcceso("");

      const [resultado, datosCuotas] = await Promise.all([
        verificarAccesoAlumno(idAlumno) as Promise<EstadoAccesoAlumno>,
        obtenerCuotasAlumno(idAlumno),
      ]);

      if (
        !resultado ||
        typeof resultado.puedeAcceder !== "boolean"
      ) {
        throw new Error(
          "El servidor devolvió una respuesta de acceso inválida."
        );
      }

      const listaCuotas = Array.isArray(datosCuotas) ? datosCuotas : [];
      setCuotas(listaCuotas);

      const permitido =
        listaCuotas.length === 0 ? true : resultado.puedeAcceder;

      setAccesoPermitido(permitido);
      setMensajeAcceso(
        permitido ? "" : resultado.mensaje ?? ""
      );
      setMotivoAcceso(permitido ? null : resultado.motivo ?? null);

      if (!permitido) {
        setSeccion("cuotas");
      }

      return permitido;

    } catch (error: unknown) {
      console.error(
        "Error verificando acceso académico:",
        error
      );

      setAccesoPermitido(null);
      setMensajeAcceso("");
      setMotivoAcceso(null);

      setErrorAcceso(
        obtenerMensajeError(
          error,
          "No se pudo verificar el estado de tu acceso académico."
        )
      );

      return null;

    } finally {
      setLoadingAcceso(false);
    }
  };

  // =====================================================
  // CARGAR GRUPOS DEL ALUMNO
  // =====================================================

  const cargarGrupos = async () => {
    if (!idAlumno) return;

    try {
      setLoadingGrupos(true);
      setErrorGrupos("");

      const datos = await obtenerGruposAlumno(idAlumno);

      setGrupos(Array.isArray(datos) ? datos : []);

    } catch (error: unknown) {
      console.error("Error obteniendo grupos:", error);

      setErrorGrupos(
        obtenerMensajeError(error, "No se pudieron cargar tus grupos.")
      );

      setGrupos([]);

    } finally {
      setLoadingGrupos(false);
    }
  };

  // =====================================================
  // CARGAR GRUPOS DISPONIBLES
  // =====================================================

  const cargarGruposDisponibles = async () => {
    try {
      setLoadingGruposDisponibles(true);
      setErrorGruposDisponibles("");

      const datos = await obtenerGruposDisponibles();

      setGruposDisponibles(
        Array.isArray(datos)
          ? datos.filter((grupo) => grupo.activo !== false)
          : []
      );

    } catch (error: unknown) {
      console.error("Error obteniendo grupos disponibles:", error);

      setErrorGruposDisponibles(
        obtenerMensajeError(
          error,
          "No se pudieron cargar los grupos disponibles."
        )
      );

      setGruposDisponibles([]);

    } finally {
      setLoadingGruposDisponibles(false);
    }
  };

  // =====================================================
  // CARGAR ASISTENCIAS
  // =====================================================

  const cargarAsistencias = async () => {
    if (!idAlumno) return;

    try {
      setLoadingAsistencias(true);
      setErrorAsistencias("");

      const datos = await obtenerAsistencias(idAlumno);

      setAsistencias(Array.isArray(datos) ? datos : []);

    } catch (error: unknown) {
      console.error("Error obteniendo asistencias:", error);

      setErrorAsistencias(
        obtenerMensajeError(
          error,
          "No se pudieron cargar tus asistencias."
        )
      );

      setAsistencias([]);

    } finally {
      setLoadingAsistencias(false);
    }
  };

  // =====================================================
  // CARGAR BOLETINES
  // =====================================================

  const cargarBoletines = async () => {
    if (!idAlumno) return;

    try {
      setLoadingBoletines(true);
      setErrorBoletines("");

      const datos = await obtenerBoletinesAlumno(idAlumno);

      setBoletines(Array.isArray(datos) ? datos : []);

    } catch (error: unknown) {
      console.error("Error obteniendo boletines:", error);

      setErrorBoletines(
        obtenerMensajeError(
          error,
          "No se pudieron cargar tus boletines."
        )
      );

      setBoletines([]);

    } finally {
      setLoadingBoletines(false);
    }
  };

  // =====================================================
  // CARGAR Y CREAR PERSONAS AUTORIZADAS
  // =====================================================

  const cargarPersonasAutorizadas = async () => {
    if (!idAlumno) return;

    try {
      setLoadingPersonasAutorizadas(true);
      setErrorPersonasAutorizadas("");

      const datos = await obtenerPersonasAutorizadas(idAlumno);

      setPersonasAutorizadas(
        Array.isArray(datos)
          ? datos.filter((persona) => persona.activo !== false)
          : []
      );

    } catch (error: unknown) {
      console.error("Error obteniendo personas autorizadas:", error);

      setErrorPersonasAutorizadas(
        obtenerMensajeError(
          error,
          "No se pudieron cargar las personas autorizadas."
        )
      );

      setPersonasAutorizadas([]);

    } finally {
      setLoadingPersonasAutorizadas(false);
    }
  };

  const actualizarCampoNuevaPersona = <
    K extends keyof FormularioNuevaPersonaAutorizada,
  >(
    campo: K,
    valor: FormularioNuevaPersonaAutorizada[K]
  ) => {
    setNuevaPersonaAutorizada((anterior) => ({
      ...anterior,
      [campo]: valor,
    }));
  };

  const handleAgregarPersonaAutorizada = async () => {
    const idAlumnoObjetivo = obtenerIdValido(idAlumno);

    if (!idAlumnoObjetivo) {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudo identificar un ID de alumno válido.",
      });
      return;
    }

    const nombre = nuevaPersonaAutorizada.nombre.trim();
    const apellido = nuevaPersonaAutorizada.apellido.trim();
    const dni = nuevaPersonaAutorizada.dni.trim();
    const parentesco = nuevaPersonaAutorizada.parentesco.trim();
    const telefono = nuevaPersonaAutorizada.telefono.trim();

    if (!nombre) {
      await Swal.fire({
        icon: "warning",
        title: "Nombre obligatorio",
        text: "Ingresá el nombre de la persona autorizada.",
      });
      return;
    }

    if (!apellido) {
      await Swal.fire({
        icon: "warning",
        title: "Apellido obligatorio",
        text: "Ingresá el apellido de la persona autorizada.",
      });
      return;
    }

    if (!dni) {
      await Swal.fire({
        icon: "warning",
        title: "DNI obligatorio",
        text: "Ingresá el DNI de la persona autorizada.",
      });
      return;
    }

    try {
      setGuardandoPersonaAutorizada(true);
      setErrorPersonasAutorizadas("");

      const respuesta = await crearPersonaAutorizada({
        id_alumno: idAlumnoObjetivo,
        nombre,
        apellido,
        dni,
        ...(parentesco ? { parentesco } : {}),
        ...(telefono ? { telefono } : {}),
      });

      setNuevaPersonaAutorizada({
        nombre: "",
        apellido: "",
        dni: "",
        parentesco: "",
        telefono: "",
      });

      await cargarPersonasAutorizadas();

      if (respuesta?.persona?.id_autorizada) {
        setFormularioPlanilla((anterior) => ({
          ...anterior,
          id_autorizada: Number(respuesta.persona.id_autorizada),
          nombre_autorizado: respuesta.persona.nombre ?? nombre,
          apellido_autorizado: respuesta.persona.apellido ?? apellido,
          dni_autorizado: respuesta.persona.dni ?? dni,
          parentesco: respuesta.persona.parentesco ?? parentesco,
        }));
      }

      await Swal.fire({
        icon: "success",
        title: "Persona autorizada registrada",
        text:
          respuesta?.mensaje ||
          "La persona autorizada se agregó correctamente.",
      });
    } catch (error: unknown) {
      console.error("Error agregando persona autorizada:", error);

      const mensajeBackend = obtenerMensajeError(
        error,
        "Ocurrió un error al registrar la persona autorizada."
      );

      const detalleValidacion = mensajeBackend.includes("menor de edad")
        ? `${mensajeBackend} (id_alumno enviado: ${idAlumnoObjetivo}). Verificá en la tabla de alumnos que es_menor esté en true (t) y que los cambios estén guardados.`
        : mensajeBackend;

      setErrorPersonasAutorizadas(detalleValidacion);

      await Swal.fire({
        icon: "error",
        title: "No se pudo agregar la persona autorizada",
        text: detalleValidacion,
      });
    } finally {
      setGuardandoPersonaAutorizada(false);
    }
  };

  // =====================================================
  // CARGAR HISTORIAL DE RETIROS
  // =====================================================

  const cargarHistorialRetiros = async () => {
    if (!idAlumno) return;

    try {
      setLoadingRetiros(true);
      setErrorRetiros("");

      const datos = await obtenerHistorialRetiros({
        id_alumno: idAlumno,
      });

      setHistorialRetiros(
        Array.isArray(datos) ? datos : []
      );

    } catch (error: unknown) {
      console.error("Error obteniendo historial:", error);

      setErrorRetiros(
        obtenerMensajeError(
          error,
          "No se pudo cargar el historial de retiros."
        )
      );

      setHistorialRetiros([]);

    } finally {
      setLoadingRetiros(false);
    }
  };

  // =====================================================
  // PLANILLA DE CONSTANCIA DE RETIRO DE MENOR
  // =====================================================

  const actualizarCampoPlanilla = <K extends keyof FormularioPlanillaRetiro>(
    campo: K,
    valor: FormularioPlanillaRetiro[K]
  ) => {
    setPlanillaSeleccionada(null);
    setFormularioPlanilla((anterior) => ({
      ...anterior,
      [campo]: valor,
    }));
  };

  const seleccionarPersonaAutorizadaPlanilla = (idAutorizada: number) => {
    setPlanillaSeleccionada(null);
    const persona = personasAutorizadas.find(
      (item) => Number(item.id_autorizada) === idAutorizada
    );

    if (!persona) {
      setFormularioPlanilla((anterior) => ({
        ...anterior,
        id_autorizada: 0,
      }));
      return;
    }

    setFormularioPlanilla((anterior) => ({
      ...anterior,
      id_autorizada: Number(persona.id_autorizada),
      nombre_autorizado: persona.nombre ?? "",
      apellido_autorizado: persona.apellido ?? "",
      dni_autorizado: persona.dni ?? "",
      parentesco: persona.parentesco ?? "",
    }));
  };

  const handleRegistrarConstanciaRetiro = async () => {
    if (!idAlumno) {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudo identificar al alumno.",
      });
      return;
    }

    if (!obtenerIdValido(formularioPlanilla.id_autorizada)) {
      await Swal.fire({
        icon: "warning",
        title: "Persona autorizada requerida",
        text: "Seleccioná una persona autorizada registrada para dejar constancia oficial del retiro.",
      });
      return;
    }

    if (!obtenerIdValido(formularioPlanilla.id_profesor)) {
      await Swal.fire({
        icon: "warning",
        title: "Profesor requerido",
        text: "Seleccioná o ingresá un ID de profesor válido que autoriza la entrega.",
      });
      return;
    }

    try {
      setRegistrandoRetiro(true);

      const detalleConstancia = [
        formularioPlanilla.observaciones.trim(),
        formularioPlanilla.dni_alumno.trim()
          ? `DNI Alumno: ${formularioPlanilla.dni_alumno.trim()}`
          : "",
        formularioPlanilla.fecha_hora
          ? `Fecha declarada: ${formatearFechaHora(formularioPlanilla.fecha_hora)}`
          : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const respuesta = await registrarRetiro({
        id_alumno: idAlumno,
        id_autorizada: Number(formularioPlanilla.id_autorizada),
        id_profesor: Number(formularioPlanilla.id_profesor),
        ...(detalleConstancia ? { observaciones: detalleConstancia } : {}),
      });

      await cargarHistorialRetiros();

      if (respuesta?.retiro?.id_retiro) {
        const planilla = await obtenerPlanillaRetiro(respuesta.retiro.id_retiro);
        setPlanillaSeleccionada(planilla);
      }

      await Swal.fire({
        icon: "success",
        title: "Constancia registrada",
        text:
          respuesta?.mensaje ||
          "El retiro del menor quedó registrado correctamente y la planilla está lista.",
      });
    } catch (error: unknown) {
      console.error("Error registrando constancia de retiro:", error);

      await Swal.fire({
        icon: "error",
        title: "No se pudo registrar el retiro",
        text: obtenerMensajeError(
          error,
          "No se pudo registrar la constancia de retiro."
        ),
      });
    } finally {
      setRegistrandoRetiro(false);
    }
  };

  const handleVerPlanillaRetiro = async (idRetiro: number) => {
    if (!obtenerIdValido(idRetiro)) {
      await Swal.fire({
        icon: "error",
        title: "Retiro inválido",
        text: "No se pudo identificar el registro de retiro.",
      });
      return;
    }

    try {
      setLoadingPlanilla(true);
      const planilla = await obtenerPlanillaRetiro(idRetiro);

      setPlanillaSeleccionada(planilla);
      setFormularioPlanilla({
        id_autorizada: Number(planilla.retiro.id_autorizada ?? 0),
        nombre_autorizado: planilla.retiro.nombre_autorizado ?? "",
        apellido_autorizado: planilla.retiro.apellido_autorizado ?? "",
        dni_autorizado: planilla.retiro.dni_autorizado ?? "",
        parentesco: planilla.retiro.parentesco ?? "",
        id_profesor: Number(planilla.retiro.id_profesor ?? 0),
        nombre_profesor: `${planilla.retiro.nombre_profesor ?? ""} ${
          planilla.retiro.apellido_profesor ?? ""
        }`.trim(),
        fecha_hora: planilla.retiro.fecha_hora
          ? String(planilla.retiro.fecha_hora).slice(0, 16)
          : obtenerFechaHoraLocalInput(),
        dni_alumno: planilla.retiro.dni_alumno ?? "",
        observaciones: planilla.retiro.observaciones ?? "",
      });

      setSeccion("planilla-retiro");
    } catch (error: unknown) {
      console.error("Error obteniendo planilla de retiro:", error);

      await Swal.fire({
        icon: "error",
        title: "No se pudo cargar la planilla",
        text: obtenerMensajeError(
          error,
          "No se pudo obtener la planilla oficial del retiro."
        ),
      });
    } finally {
      setLoadingPlanilla(false);
    }
  };

  const handleDescargarPlanillaTexto = () => {
    const nombreAlumnoActual = `${
      alumno?.nombre ?? usuario?.nombre ?? "Alumno"
    } ${alumno?.apellido ?? usuario?.apellido ?? ""}`.trim();

    const retiroOficial = planillaSeleccionada?.retiro;

    const contenido = [
      "============================================================",
      planillaSeleccionada?.titulo ||
        "PLANILLA DE CONSTANCIA DE RETIRO DE MENOR DE EDAD",
      planillaSeleccionada?.academia || "NEW ERA ACADEMY",
      "============================================================",
      retiroOficial
        ? `N° de Constancia Oficial: #${retiroOficial.id_retiro}`
        : "Estado: Borrador / Pendiente de registro",
      `Fecha y Hora de Retiro: ${
        retiroOficial
          ? formatearFechaHora(retiroOficial.fecha_hora)
          : formatearFechaHora(formularioPlanilla.fecha_hora)
      }`,
      "",
      "1. DATOS DEL ALUMNO MENOR DE EDAD",
      `   - Nombre y Apellido: ${
        retiroOficial
          ? `${retiroOficial.nombre_alumno} ${retiroOficial.apellido_alumno}`
          : nombreAlumnoActual
      }`,
      `   - ID Alumno: #${idAlumno ?? "-"}`,
      `   - DNI Alumno: ${
        retiroOficial?.dni_alumno || formularioPlanilla.dni_alumno || "-"
      }`,
      "",
      "2. DATOS DEL ADULTO AUTORIZADO QUE RETIRA",
      `   - Nombre y Apellido: ${
        retiroOficial
          ? `${retiroOficial.nombre_autorizado} ${retiroOficial.apellido_autorizado}`
          : `${formularioPlanilla.nombre_autorizado} ${formularioPlanilla.apellido_autorizado}`.trim() ||
            "-"
      }`,
      `   - DNI: ${
        retiroOficial?.dni_autorizado ||
        formularioPlanilla.dni_autorizado ||
        "-"
      }`,
      `   - Vínculo / Parentesco: ${
        retiroOficial?.parentesco || formularioPlanilla.parentesco || "-"
      }`,
      "",
      "3. DATOS DEL DOCENTE / RESPONSABLE QUE ENTREGA",
      `   - Profesor/a: ${
        retiroOficial
          ? `${retiroOficial.nombre_profesor} ${retiroOficial.apellido_profesor}`
          : formularioPlanilla.nombre_profesor ||
            (formularioPlanilla.id_profesor
              ? `Profesor #${formularioPlanilla.id_profesor}`
              : "-")
      }`,
      "",
      "4. OBSERVACIONES",
      `   ${
        retiroOficial?.observaciones ||
        formularioPlanilla.observaciones ||
        "Sin observaciones adicionales."
      }`,
      "",
      "------------------------------------------------------------",
      "Dejo constancia de haber retirado al menor de edad arriba",
      "mencionado de las instalaciones de New Era Academy, habiendo",
      "acreditado mi identidad ante el docente responsable.",
      "",
      "Firma del Adulto que retira: _______________________________",
      "Aclaración y DNI:            _______________________________",
      "",
      "Firma del Profesor/a:        _______________________________",
      "============================================================",
    ].join("\n");

    const blob = new Blob([contenido], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `constancia-retiro-alumno-${idAlumno ?? "menor"}.txt`;
    enlace.click();
    URL.revokeObjectURL(url);
  };

  // =====================================================
  // CARGAR CUOTAS
  // =====================================================

  const cargarCuotas = async () => {
    if (!idAlumno) return;

    try {
      setLoadingCuotas(true);
      setErrorCuotas("");

      const datos = await obtenerCuotasAlumno(idAlumno);

      setCuotas(Array.isArray(datos) ? datos : []);

    } catch (error: unknown) {
      console.error("Error obteniendo cuotas:", error);

      setErrorCuotas(
        obtenerMensajeError(error, "No se pudieron cargar las cuotas.")
      );

      setCuotas([]);

    } finally {
      setLoadingCuotas(false);
    }
  };

  // =====================================================
  // ACTUALIZAR ESTADO DE PAGO
  // =====================================================

  const actualizarEstadoPago = async () => {
    if (!idAlumno) return;

    try {
      setLoadingCuotas(true);
      setLoadingAcceso(true);

      setErrorCuotas("");
      setErrorAcceso("");

      const [datosCuotas, resultadoAcceso] = await Promise.all([
        obtenerCuotasAlumno(idAlumno),
        verificarAccesoAlumno(idAlumno) as Promise<EstadoAccesoAlumno>,
      ]);

      if (
        !resultadoAcceso ||
        typeof resultadoAcceso.puedeAcceder !== "boolean"
      ) {
        throw new Error(
          "No se pudo obtener un estado de acceso válido."
        );
      }

      const listaCuotas = Array.isArray(datosCuotas) ? datosCuotas : [];
      setCuotas(listaCuotas);

      const permitido =
        listaCuotas.length === 0 ? true : resultadoAcceso.puedeAcceder;

      setAccesoPermitido(permitido);
      setMensajeAcceso(
        permitido ? "" : resultadoAcceso.mensaje ?? ""
      );
      setMotivoAcceso(permitido ? null : resultadoAcceso.motivo ?? null);

      if (!permitido) {
        setSeccion("cuotas");
      }

      await Swal.fire({
        icon: permitido ? "success" : "warning",
        title: permitido
          ? "¡Acceso habilitado!"
          : "Acceso todavía restringido",
        text: permitido
          ? listaCuotas.length === 0
            ? "Tu acceso académico está habilitado. Todavía no tenés cuotas registradas."
            : "Tu acceso académico está habilitado. ¡Ya podés ingresar a tus secciones!"
          : resultadoAcceso.mensaje ||
            resultadoAcceso.motivo ||
            "Tenés una cuota vencida pendiente de pago.",
        confirmButtonText: "Aceptar",
      });

    } catch (error: unknown) {
      console.error("Error actualizando estado de pago:", error);

      const mensaje = obtenerMensajeError(
        error,
        "No se pudo actualizar el estado del pago."
      );

      setErrorAcceso(mensaje);
      setAccesoPermitido(null);
      setMensajeAcceso("");
      setMotivoAcceso(null);

      await Swal.fire({
        icon: "error",
        title: "Error al verificar el pago",
        text: mensaje,
        confirmButtonText: "Aceptar",
      });

    } finally {
      setLoadingCuotas(false);
      setLoadingAcceso(false);
    }
  };

  // =====================================================
  // PAGAR CUOTA
  // =====================================================

  const handlePagarCuota = async (idCuota: number) => {
    if (!obtenerIdValido(idCuota)) {
      await Swal.fire({
        icon: "error",
        title: "Cuota inválida",
        text: "No se pudo identificar la cuota.",
      });

      return;
    }

    try {
      setPagandoCuota(idCuota);

      const resultado = await crearPago(idCuota);

      const url =
        resultado?.init_point ??
        resultado?.sandbox_init_point ??
        resultado?.url;

      if (typeof url === "string" && url.trim()) {
        window.location.href = url;
        return;
      }

      await Swal.fire({
        icon: "success",
        title: "Pago creado",
        text: "El pago fue creado, pero no se recibió una URL de Mercado Pago.",
      });

      await cargarCuotas();

    } catch (error: unknown) {
      console.error("Error creando pago:", error);

      await Swal.fire({
        icon: "error",
        title: "No se pudo iniciar el pago",
        text: obtenerMensajeError(
          error,
          "No se pudo iniciar el pago."
        ),
      });

    } finally {
      setPagandoCuota(null);
    }
  };

  // =====================================================
  // CARGA INICIAL
  // =====================================================

  useEffect(() => {
    if (!idAlumno) return;

    let activo = true;

    const cargarDatosIniciales = async () => {
      try {
        setLoadingAcceso(true);
        setLoadingCuotas(true);
        setErrorAcceso("");
        setErrorCuotas("");

        const [resultado, datosCuotas] = await Promise.all([
          verificarAccesoAlumno(idAlumno) as Promise<EstadoAccesoAlumno>,
          obtenerCuotasAlumno(idAlumno),
        ]);

        if (!activo) return;

        if (
          !resultado ||
          typeof resultado.puedeAcceder !== "boolean"
        ) {
          throw new Error("Respuesta de acceso inválida.");
        }

        const listaCuotas = Array.isArray(datosCuotas) ? datosCuotas : [];
        setCuotas(listaCuotas);

        const permitido =
          listaCuotas.length === 0 ? true : resultado.puedeAcceder;

        setAccesoPermitido(permitido);
        setMensajeAcceso(
          permitido ? "" : resultado.mensaje ?? ""
        );
        setMotivoAcceso(permitido ? null : resultado.motivo ?? null);

        if (!permitido) {
          setSeccion("cuotas");
        }

      } catch (error: unknown) {
        console.error(
          "Error verificando acceso inicial:",
          error
        );

        if (!activo) return;

        setAccesoPermitido(null);
        setMensajeAcceso("");
        setMotivoAcceso(null);

        setErrorAcceso(
          obtenerMensajeError(
            error,
            "No se pudo verificar tu acceso académico."
          )
        );

      } finally {
        if (activo) {
          setLoadingAcceso(false);
          setLoadingCuotas(false);
        }
      }
    };

    void cargarDatosIniciales();

    return () => {
      activo = false;
    };
  }, [idAlumno]);

  // =====================================================
  // INFORMACIÓN ACADÉMICA
  // =====================================================

  useEffect(() => {
    if (!idAlumno || accesoPermitido !== true) return;

    void cargarGrupos();
    void cargarAsistencias();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idAlumno, accesoPermitido]);

  // =====================================================
  // BOLETINES Y RETIROS
  // =====================================================

  useEffect(() => {
    if (!idAlumno) return;

    void cargarBoletines();
    void cargarPersonasAutorizadas();
    void cargarHistorialRetiros();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idAlumno]);

  // =====================================================
  // AUTOCOMPLETAR DATOS DE PLANILLA SEGÚN PERSONAS Y GRUPOS
  // =====================================================

  useEffect(() => {
    if (personasAutorizadas.length === 0) return;

    setFormularioPlanilla((anterior) => {
      if (anterior.id_autorizada > 0) return anterior;
      const primera = personasAutorizadas[0];

      return {
        ...anterior,
        id_autorizada: Number(primera.id_autorizada),
        nombre_autorizado: primera.nombre ?? "",
        apellido_autorizado: primera.apellido ?? "",
        dni_autorizado: primera.dni ?? "",
        parentesco: primera.parentesco ?? "",
      };
    });
  }, [personasAutorizadas]);

  useEffect(() => {
    if (grupos.length === 0) return;

    const grupoConProfesor = grupos.find((g) =>
      obtenerIdValido((g as Grupo & { id_profesor?: unknown }).id_profesor)
    ) as (Grupo & { id_profesor?: number }) | undefined;

    if (!grupoConProfesor?.id_profesor) return;

    setFormularioPlanilla((anterior) => {
      if (anterior.id_profesor > 0) return anterior;

      return {
        ...anterior,
        id_profesor: Number(grupoConProfesor.id_profesor),
        nombre_profesor: grupoConProfesor.profesor ?? "",
      };
    });
  }, [grupos]);

  // =====================================================
  // GRUPOS DISPONIBLES
  // =====================================================

  useEffect(() => {
    if (seccion !== "inscribirme") return;

    void cargarGruposDisponibles();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seccion]);

  // =====================================================
  // INSCRIBIRSE
  // =====================================================

  const handleInscribirse = async (idGrupo: number) => {
    if (!idAlumno) {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudo identificar al alumno.",
      });

      return;
    }

    if (!obtenerIdValido(idGrupo)) {
      await Swal.fire({
        icon: "error",
        title: "Grupo inválido",
        text: "No se pudo identificar el grupo.",
      });

      return;
    }

    try {
      setInscribiendo(idGrupo);
      setMensajeInscripcion("");

      await inscribirseGrupo(idAlumno, idGrupo);

      setMensajeInscripcion(
        "¡Te inscribiste correctamente al grupo!"
      );

      await Swal.fire({
        icon: "success",
        title: "¡Inscripción exitosa!",
        text: "Te inscribiste correctamente al grupo.",
      });

      await Promise.all([
        cargarGrupos(),
        cargarGruposDisponibles(),
      ]);

    } catch (error: unknown) {
      console.error("Error inscribiendo:", error);

      const mensaje = obtenerMensajeError(
        error,
        "No se pudo realizar la inscripción."
      );

      setMensajeInscripcion(mensaje);

      await Swal.fire({
        icon: "error",
        title: "No se pudo inscribir",
        text: mensaje,
      });

    } finally {
      setInscribiendo(null);
    }
  };

  // =====================================================
  // CANCELAR INSCRIPCIÓN
  // =====================================================

  const handleEliminarInscripcion = async (
    idInscripcion: number
  ) => {
    if (!obtenerIdValido(idInscripcion)) {
      await Swal.fire({
        icon: "error",
        title: "Inscripción inválida",
        text: "No se pudo identificar la inscripción.",
      });

      return;
    }

    const confirmacion = await Swal.fire({
      icon: "warning",
      title: "¿Cancelar inscripción?",
      text: "Se eliminará tu inscripción y se devolverá el crédito utilizado.",
      showCancelButton: true,
      confirmButtonText: "Sí, cancelar",
      cancelButtonText: "No",
      confirmButtonColor: "#d33",
    });

    if (!confirmacion.isConfirmed) return;

    try {
      setEliminandoInscripcion(idInscripcion);

      await eliminarInscripcion(idInscripcion);

      await Swal.fire({
        icon: "success",
        title: "Inscripción cancelada",
        text: "La inscripción fue eliminada correctamente.",
      });

      await Promise.all([
        cargarGrupos(),
        cargarGruposDisponibles(),
      ]);

    } catch (error: unknown) {
      console.error("Error eliminando inscripción:", error);

      await Swal.fire({
        icon: "error",
        title: "No se pudo cancelar",
        text: obtenerMensajeError(
          error,
          "No se pudo eliminar la inscripción."
        ),
      });

    } finally {
      setEliminandoInscripcion(null);
    }
  };

  // =====================================================
  // CERRAR SESIÓN
  // =====================================================

  const cerrarSesion = () => {
    localStorage.removeItem("usuario");
    navigate("/login");
  };

  // =====================================================
  // ESTADOS GENERALES
  // =====================================================

  if (loadingAlumno) {
    return (
      <div className="dashboard-loading">
        <div className="loading-spinner" />
        <p>Cargando información del alumno...</p>
      </div>
    );
  }

  if (errorAlumno) {
    return (
      <div className="dashboard-error">
        <h2>Error</h2>
        <p>{errorAlumno}</p>

        <button onClick={cerrarSesion}>
          Volver al inicio de sesión
        </button>
      </div>
    );
  }

  if (
    loadingAcceso ||
    (accesoPermitido === null && !errorAcceso)
  ) {
    return (
      <div className="dashboard-loading">
        <div className="loading-spinner" />
        <p>Verificando tu acceso académico...</p>
      </div>
    );
  }

  // =====================================================
  // DATOS DEL ALUMNO
  // =====================================================

  const nombreAlumno =
    alumno?.nombre ?? usuario?.nombre ?? "Alumno";

  const apellidoAlumno =
    alumno?.apellido ?? usuario?.apellido ?? "";

  const nombreCompleto =
    `${nombreAlumno} ${apellidoAlumno}`.trim();

  const gruposInscritos = new Set(
    grupos.map((grupo) => Number(grupo.id_grupo))
  );

  const gruposDisponiblesFiltrados =
    gruposDisponibles.filter(
      (grupo) =>
        grupo.activo !== false &&
        !gruposInscritos.has(Number(grupo.id_grupo))
    );

  const profesoresGrupos = Array.from(
    new Map(
      grupos
        .map((g) => {
          const grupoConProf = g as Grupo & { id_profesor?: unknown };
          const idProf = obtenerIdValido(grupoConProf.id_profesor);
          if (!idProf) return null;
          return [
            idProf,
            {
              id_profesor: idProf,
              nombre: grupoConProf.profesor ?? `Profesor #${idProf}`,
            },
          ] as const;
        })
        .filter(
          (item): item is readonly [number, { id_profesor: number; nombre: string }] =>
            item !== null
        )
    ).values()
  );

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <div className="alumno-dashboard">

      {/* =================================================
          SIDEBAR
      ================================================= */}

      <aside className="sidebar">

        <div className="sidebar-logo">
          <div className="logo-icon">NE</div>

          <div>
            <h2>New Era</h2>
            <span>Academy</span>
          </div>
        </div>

        <div className="sidebar-user">
          <div className="user-avatar">
            {nombreAlumno.charAt(0).toUpperCase()}
          </div>

          <div>
            <strong>{nombreCompleto}</strong>
            <span>Alumno</span>
          </div>
        </div>

        <nav className="sidebar-nav">

          {accesoPermitido === true && (
            <>
              <button
                className={seccion === "inicio" ? "active" : ""}
                onClick={() => setSeccion("inicio")}
              >
                🏠 <span>Inicio</span>
              </button>

              <button
                className={seccion === "grupos" ? "active" : ""}
                onClick={() => setSeccion("grupos")}
              >
                👥 <span>Mis grupos</span>
              </button>

              <button
                className={seccion === "asistencia" ? "active" : ""}
                onClick={() => setSeccion("asistencia")}
              >
                📋 <span>Asistencia</span>
              </button>

              <button
                className={seccion === "inscribirme" ? "active" : ""}
                onClick={() => setSeccion("inscribirme")}
              >
                ➕ <span>Inscribirme</span>
              </button>
            </>
          )}

          <button
            className={seccion === "boletines" ? "active" : ""}
            onClick={() => setSeccion("boletines")}
          >
            📑 <span>Mis boletines</span>
          </button>

          <button
            className={seccion === "retiros" ? "active" : ""}
            onClick={() => setSeccion("retiros")}
          >
            👨‍👩‍👧 <span>Personas autorizadas</span>
          </button>

          <button
            className={
              seccion === "planilla-retiro" ? "active" : ""
            }
            onClick={() => setSeccion("planilla-retiro")}
          >
            📝 <span>Planilla de retiro</span>
          </button>

          <button
            className={
              seccion === "historial-retiros" ? "active" : ""
            }
            onClick={() => setSeccion("historial-retiros")}
          >
            🕒 <span>Historial de retiros</span>
          </button>

          <button
            className={seccion === "cuotas" ? "active" : ""}
            onClick={() => setSeccion("cuotas")}
          >
            💳 <span>Cuotas</span>
          </button>

          <button
            className={seccion === "perfil" ? "active" : ""}
            onClick={() => setSeccion("perfil")}
          >
            👤 <span>Mi perfil</span>
          </button>

        </nav>

        <button className="logout-button" onClick={cerrarSesion}>
          🚪 <span>Cerrar sesión</span>
        </button>

      </aside>

      {/* =================================================
          CONTENIDO PRINCIPAL
      ================================================= */}

      <main className="dashboard-main">

        {/* HEADER */}

        <header className="dashboard-header">

          <div>
            <h1>
              {seccion === "inicio" && "¡Bienvenido de nuevo!"}
              {seccion === "grupos" && "Mis grupos"}
              {seccion === "asistencia" && "Mi asistencia"}
              {seccion === "inscribirme" && "Inscribirme"}
              {seccion === "boletines" && "Mis boletines"}
              {seccion === "retiros" && "Personas autorizadas"}
              {seccion === "planilla-retiro" &&
                "Planilla de retiro de menor"}
              {seccion === "historial-retiros" && "Historial de retiros"}
              {seccion === "cuotas" && "Mis cuotas"}
              {seccion === "perfil" && "Mi perfil"}
            </h1>

            <p>
              {seccion === "inicio"
                ? "Este es tu resumen académico."
                : "Gestioná tu información desde aquí."}
            </p>
          </div>

          <div className="header-user">
            <div className="header-avatar">
              {nombreAlumno.charAt(0).toUpperCase()}
            </div>
          </div>

        </header>

        {/* =================================================
            RESTRICCIÓN DE ACCESO
        ================================================= */}

        {accesoPermitido === false && !loadingAcceso && (
          <div className="dashboard-warning" role="alert">

            <strong>
              Acceso académico restringido.
            </strong>

            <p>
              {mensajeAcceso ||
                motivoAcceso ||
                "Tenés una cuota vencida pendiente. Podés consultar tus cuotas y realizar el pago desde esta sección."}
            </p>

            <div className="restriction-actions">

              <button
                type="button"
                className="primary-button"
                onClick={() => setSeccion("cuotas")}
              >
                Ir a mis cuotas
              </button>

              <button
                type="button"
                className="secondary-button"
                onClick={() => void cargarEstadoAcceso()}
                disabled={loadingAcceso}
              >
                {loadingAcceso
                  ? "Verificando..."
                  : "Actualizar estado de pago"}
              </button>

            </div>
          </div>
        )}

        {/* =================================================
            ERROR DE VERIFICACIÓN
        ================================================= */}

        {accesoPermitido === null &&
          !loadingAcceso &&
          errorAcceso && (
            <div className="dashboard-warning" role="alert">

              <strong>
                No se pudo verificar tu acceso académico.
              </strong>

              <p>{errorAcceso}</p>

              <button
                type="button"
                className="secondary-button"
                onClick={() => void cargarEstadoAcceso()}
                disabled={loadingAcceso}
              >
                {loadingAcceso
                  ? "Verificando..."
                  : "Reintentar verificación"}
              </button>

            </div>
          )}

        {/* =================================================
            INICIO
        ================================================= */}

        {accesoPermitido === true && seccion === "inicio" && (
          <section className="dashboard-section">

            <div className="welcome-card">
              <div>
                <span>¡Hola!</span>
                <h2>{nombreCompleto}</h2>
                <p>
                  Seguí disfrutando de tus clases y alcanzá tus objetivos.
                </p>
              </div>
            </div>

            <div className="stats-grid">

              <div className="stat-card">
                <div className="stat-icon">👥</div>
                <div>
                  <span>Mis grupos</span>
                  <strong>{grupos.length}</strong>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon">📋</div>
                <div>
                  <span>Asistencias</span>
                  <strong>{asistencias.length}</strong>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon">💳</div>
                <div>
                  <span>Cuotas</span>
                  <strong>{cuotas.length}</strong>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon">📑</div>
                <div>
                  <span>Boletines</span>
                  <strong>{boletines.length}</strong>
                </div>
              </div>

            </div>

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Información del alumno</h3>
                  <p>Tus datos registrados</p>
                </div>
              </div>

              <div className="student-info-grid">

                <div>
                  <span>Nombre</span>
                  <strong>{nombreAlumno}</strong>
                </div>

                <div>
                  <span>Apellido</span>
                  <strong>{apellidoAlumno}</strong>
                </div>

                <div>
                  <span>Usuario</span>
                  <strong>
                    {usuario?.username ?? usuario?.email ?? "-"}
                  </strong>
                </div>

              </div>
            </div>

          </section>
        )}

        {/* =================================================
            MIS GRUPOS
        ================================================= */}

        {accesoPermitido === true && seccion === "grupos" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Mis grupos</h3>
                  <p>Grupos en los que estás inscripto</p>
                </div>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void cargarGrupos()}
                  disabled={loadingGrupos}
                >
                  {loadingGrupos ? "Actualizando..." : "Actualizar"}
                </button>
              </div>

              {loadingGrupos ? (
                <div className="empty-state">
                  <p>Cargando grupos...</p>
                </div>
              ) : errorGrupos ? (
                <div className="dashboard-warning" role="alert">
                  {errorGrupos}
                </div>
              ) : grupos.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">👥</div>
                  <h3>No tenés grupos</h3>
                  <p>
                    Todavía no estás inscripto en ningún grupo.
                  </p>

                  <button
                    className="primary-button"
                    onClick={() => setSeccion("inscribirme")}
                  >
                    Ver grupos disponibles
                  </button>
                </div>
              ) : (
                <div className="groups-grid">

                  {grupos.map((grupo) => (
                    <div className="group-card" key={grupo.id_grupo}>

                      <div className="group-card-header">
                        <span>{grupo.disciplina}</span>
                        <span>{grupo.nivel}</span>
                      </div>

                      <h3>{grupo.disciplina}</h3>

                      <p>Nivel: {grupo.nivel}</p>

                      {grupo.profesor && (
                        <p>👨‍🏫 Profesor: {grupo.profesor}</p>
                      )}

                      {grupo.horarios && grupo.horarios.length > 0 && (
                        <div className="group-schedule">
                          {grupo.horarios.map((horario) => (
                            <div key={horario.id_horario}>
                              📅 {horario.dia_semana}
                              <br />
                              🕐 {horario.hora_inicio}
                              {" - "}
                              {horario.hora_fin}
                            </div>
                          ))}
                        </div>
                      )}

                      {grupo.id_inscripcion && (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={
                            eliminandoInscripcion === grupo.id_inscripcion
                          }
                          onClick={() =>
                            void handleEliminarInscripcion(
                              grupo.id_inscripcion!
                            )
                          }
                        >
                          {eliminandoInscripcion === grupo.id_inscripcion
                            ? "Cancelando..."
                            : "Cancelar inscripción"}
                        </button>
                      )}

                    </div>
                  ))}

                </div>
              )}

            </div>
          </section>
        )}

        {/* =================================================
            ASISTENCIAS
        ================================================= */}

        {accesoPermitido === true && seccion === "asistencia" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Historial de asistencia</h3>
                  <p>Consultá tus asistencias</p>
                </div>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void cargarAsistencias()}
                  disabled={loadingAsistencias}
                >
                  {loadingAsistencias ? "Actualizando..." : "Actualizar"}
                </button>
              </div>

              {loadingAsistencias ? (
                <div className="empty-state">
                  <p>Cargando asistencias...</p>
                </div>
              ) : errorAsistencias ? (
                <div className="dashboard-warning" role="alert">
                  {errorAsistencias}
                </div>
              ) : asistencias.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">📋</div>
                  <h3>No hay asistencias</h3>
                  <p>
                    Todavía no tenés asistencias registradas.
                  </p>
                </div>
              ) : (
                <div className="attendance-table-wrapper">

                  <table className="attendance-table">

                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Grupo</th>
                        <th>Disciplina</th>
                        <th>Estado</th>
                      </tr>
                    </thead>

                    <tbody>
                      {asistencias.map((asistencia) => {
                        const presente =
                          asistencia.estado?.toLowerCase() === "presente";

                        return (
                          <tr key={asistencia.id_asistencia}>

                            <td>
                              {formatearFecha(asistencia.fecha)}
                            </td>

                            <td>{asistencia.grupo ?? "-"}</td>

                            <td>{asistencia.disciplina ?? "-"}</td>

                            <td>
                              <span
                                className={
                                  presente
                                    ? "status-present"
                                    : "status-absent"
                                }
                              >
                                {asistencia.estado}
                              </span>
                            </td>

                          </tr>
                        );
                      })}
                    </tbody>

                  </table>
                </div>
              )}

            </div>
          </section>
        )}

        {/* =================================================
            INSCRIBIRME
        ================================================= */}

        {accesoPermitido === true && seccion === "inscribirme" && (
          <section className="dashboard-section">

            {mensajeInscripcion && (
              <div
                className="dashboard-success"
                role="status"
                aria-live="polite"
              >
                {mensajeInscripcion}
              </div>
            )}

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Grupos disponibles</h3>
                  <p>
                    Elegí el grupo al que querés inscribirte.
                  </p>
                </div>
              </div>

              {loadingGruposDisponibles ? (
                <div className="empty-state">
                  <p>Cargando grupos disponibles...</p>
                </div>
              ) : errorGruposDisponibles ? (
                <div className="dashboard-warning" role="alert">
                  {errorGruposDisponibles}
                </div>
              ) : gruposDisponiblesFiltrados.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">📚</div>
                  <h3>No hay grupos disponibles</h3>
                  <p>
                    En este momento no hay grupos disponibles para inscribirse.
                  </p>
                </div>
              ) : (
                <div className="groups-grid">

                  {gruposDisponiblesFiltrados.map((grupo) => (
                    <div className="group-card" key={grupo.id_grupo}>

                      <div className="group-card-header">
                        <span>{grupo.disciplina}</span>
                        <span>{grupo.nivel}</span>
                      </div>

                      <h3>{grupo.disciplina}</h3>

                      <p>Nivel: {grupo.nivel}</p>

                      {grupo.profesor && (
                        <p>👨‍🏫 Profesor: {grupo.profesor}</p>
                      )}

                      {grupo.horarios && grupo.horarios.length > 0 && (
                        <div className="group-schedule">
                          {grupo.horarios.map((horario) => (
                            <div key={horario.id_horario}>
                              📅 {horario.dia_semana}
                              <br />
                              🕐 {horario.hora_inicio}
                              {" - "}
                              {horario.hora_fin}
                            </div>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        className="primary-button"
                        disabled={inscribiendo === grupo.id_grupo}
                        onClick={() =>
                          void handleInscribirse(grupo.id_grupo)
                        }
                      >
                        {inscribiendo === grupo.id_grupo
                          ? "Inscribiendo..."
                          : "Inscribirme"}
                      </button>

                    </div>
                  ))}

                </div>
              )}

            </div>
          </section>
        )}

        {/* =================================================
            BOLETINES
        ================================================= */}

        {seccion === "boletines" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Mis boletines</h3>
                  <p>
                    Consultá tus evaluaciones y observaciones de los profesores.
                  </p>
                </div>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void cargarBoletines()}
                  disabled={loadingBoletines}
                >
                  {loadingBoletines ? "Actualizando..." : "Actualizar"}
                </button>
              </div>

              {loadingBoletines ? (
                <div className="empty-state">
                  <p>Cargando boletines...</p>
                </div>
              ) : errorBoletines ? (
                <div className="dashboard-warning" role="alert">
                  {errorBoletines}
                </div>
              ) : boletines.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">📑</div>
                  <h3>Todavía no tenés boletines</h3>
                  <p>
                    Cuando tus profesores registren tus evaluaciones,
                    vas a poder consultarlas desde acá.
                  </p>
                </div>
              ) : (
                <div className="groups-grid">

                  {boletines.map((boletin) => (
                    <article
                      className="group-card"
                      key={boletin.id_boletin}
                    >

                      <div className="group-card-header">
                        <span>
                          {boletin.periodo ?? "Período de evaluación"}
                        </span>

                        <span>{boletin.anio}</span>
                      </div>

                      <h3>
                        {boletin.disciplina ??
                          "Evaluación académica"}
                      </h3>

                      {boletin.nivel && (
                        <p>
                          <strong>Nivel:</strong> {boletin.nivel}
                        </p>
                      )}

                      <p>
                        <strong>Profesor:</strong>{" "}
                        {`${boletin.nombre_profesor ?? ""} ${
                          boletin.apellido_profesor ?? ""
                        }`.trim() || "No informado"}
                      </p>

                      <p>
                        <strong>Fecha de evaluación:</strong>{" "}
                        {formatearFecha(boletin.fecha_evaluacion)}
                      </p>

                      <div className="student-info-grid">

                        <div>
                          <span>Período</span>
                          <strong>
                            {boletin.periodo ?? "No informado"}
                          </strong>
                        </div>

                        <div>
                          <span>Año</span>
                          <strong>{boletin.anio}</strong>
                        </div>

                      </div>

                      <div className="dashboard-card">
                        <strong>Observaciones del profesor</strong>

                        <p>
                          {boletin.observaciones?.trim() ||
                            "No se registraron observaciones."}
                        </p>
                      </div>

                    </article>
                  ))}

                </div>
              )}

            </div>
          </section>
        )}

        {/* =================================================
            PERSONAS AUTORIZADAS
        ================================================= */}

        {seccion === "retiros" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Personas autorizadas</h3>
                  <p>
                    Adultos registrados que pueden retirarte de la academia.
                  </p>
                </div>

                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setSeccion("perfil")}
                  >
                    ➕ Agregar en Mi perfil
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setSeccion("planilla-retiro")}
                  >
                    📝 Completar planilla de retiro
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void cargarPersonasAutorizadas()}
                    disabled={loadingPersonasAutorizadas}
                  >
                    {loadingPersonasAutorizadas
                      ? "Actualizando..."
                      : "Actualizar"}
                  </button>
                </div>
              </div>

              <div className="dashboard-warning">
                <strong>Información importante</strong>

                <p>
                  La entrega se realiza únicamente después de que
                  el profesor verifique la identidad del adulto autorizado.
                  Podés agregar personas autorizadas desde la sección{" "}
                  <strong>Mi perfil</strong>.
                </p>
              </div>

              {loadingPersonasAutorizadas ? (
                <div className="empty-state">
                  <p>Cargando personas autorizadas...</p>
                </div>
              ) : errorPersonasAutorizadas ? (
                <div className="dashboard-warning" role="alert">
                  {errorPersonasAutorizadas}
                </div>
              ) : personasAutorizadas.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">👨‍👩‍👧</div>
                  <h3>No hay personas autorizadas</h3>
                  <p>
                    Todavía no hay adultos registrados para tu retiro.
                    Podés agregarlos desde Mi perfil.
                  </p>

                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setSeccion("perfil")}
                  >
                    Ir a Mi perfil para agregar
                  </button>
                </div>
              ) : (
                <div className="groups-grid">

                  {personasAutorizadas.map((persona) => (
                    <article
                      className="group-card"
                      key={persona.id_autorizada}
                    >

                      <div className="group-card-header">
                        <span>Persona autorizada</span>
                        <span>Activa</span>
                      </div>

                      <h3>
                        {persona.nombre} {persona.apellido}
                      </h3>

                      <p>
                        <strong>DNI:</strong> {persona.dni}
                      </p>

                      <p>
                        <strong>Parentesco:</strong>{" "}
                        {persona.parentesco || "No especificado"}
                      </p>

                      <p>
                        <strong>Teléfono:</strong>{" "}
                        {persona.telefono || "No informado"}
                      </p>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          seleccionarPersonaAutorizadaPlanilla(
                            Number(persona.id_autorizada)
                          );
                          setSeccion("planilla-retiro");
                        }}
                      >
                        📝 Generar planilla de retiro
                      </button>

                    </article>
                  ))}

                </div>
              )}

            </div>
          </section>
        )}

        {/* =================================================
            PLANILLA DE CONSTANCIA DE RETIRO DE MENOR
        ================================================= */}

        {seccion === "planilla-retiro" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Planilla de constancia de retiro de menor</h3>
                  <p>
                    Completá los datos del adulto autorizado para dejar
                    constancia formal del retiro del alumno menor de edad.
                  </p>
                </div>

                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => window.print()}
                  >
                    🖨️ Imprimir / PDF
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleDescargarPlanillaTexto}
                  >
                    ⬇️ Descargar constancia
                  </button>
                </div>
              </div>

              <div className="dashboard-warning">
                <strong>Declaración de retiro de menor de edad</strong>
                <p>
                  Completá los campos de la constancia. Podés registrarla
                  en el sistema con una persona autorizada habilitada y
                  generar el comprobante firmado para presentar en la academia.
                </p>
              </div>

              {/* FORMULARIO DE CARGA DE DATOS */}
              <div className="student-info-grid">

                <div>
                  <span>Persona autorizada registrada</span>
                  <select
                    value={formularioPlanilla.id_autorizada}
                    onChange={(e) =>
                      seleccionarPersonaAutorizadaPlanilla(
                        Number(e.target.value)
                      )
                    }
                    disabled={registrandoRetiro}
                  >
                    <option value={0}>
                      Seleccioná un adulto autorizado...
                    </option>
                    {personasAutorizadas.map((persona) => (
                      <option
                        key={persona.id_autorizada}
                        value={persona.id_autorizada}
                      >
                        {persona.nombre} {persona.apellido} — DNI{" "}
                        {persona.dni}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span>Nombre del adulto que retira</span>
                  <input
                    type="text"
                    placeholder="Nombre"
                    value={formularioPlanilla.nombre_autorizado}
                    onChange={(e) =>
                      actualizarCampoPlanilla(
                        "nombre_autorizado",
                        e.target.value
                      )
                    }
                    disabled={registrandoRetiro}
                  />
                </div>

                <div>
                  <span>Apellido del adulto que retira</span>
                  <input
                    type="text"
                    placeholder="Apellido"
                    value={formularioPlanilla.apellido_autorizado}
                    onChange={(e) =>
                      actualizarCampoPlanilla(
                        "apellido_autorizado",
                        e.target.value
                      )
                    }
                    disabled={registrandoRetiro}
                  />
                </div>

                <div>
                  <span>DNI del adulto que retira</span>
                  <input
                    type="text"
                    placeholder="Ej: 30123456"
                    value={formularioPlanilla.dni_autorizado}
                    onChange={(e) =>
                      actualizarCampoPlanilla(
                        "dni_autorizado",
                        e.target.value
                      )
                    }
                    disabled={registrandoRetiro}
                  />
                </div>

                <div>
                  <span>Parentesco / Vínculo</span>
                  <input
                    type="text"
                    placeholder="Madre, Padre, Tutor/a..."
                    value={formularioPlanilla.parentesco}
                    onChange={(e) =>
                      actualizarCampoPlanilla("parentesco", e.target.value)
                    }
                    disabled={registrandoRetiro}
                  />
                </div>

                <div>
                  <span>DNI del alumno menor</span>
                  <input
                    type="text"
                    placeholder="DNI del menor"
                    value={formularioPlanilla.dni_alumno}
                    onChange={(e) =>
                      actualizarCampoPlanilla("dni_alumno", e.target.value)
                    }
                    disabled={registrandoRetiro}
                  />
                </div>

                <div>
                  <span>Profesor que entrega al menor</span>
                  {profesoresGrupos.length > 0 ? (
                    <select
                      value={formularioPlanilla.id_profesor}
                      onChange={(e) => {
                        const idProf = Number(e.target.value);
                        const encontrado = profesoresGrupos.find(
                          (p) => p.id_profesor === idProf
                        );
                        setPlanillaSeleccionada(null);
                        setFormularioPlanilla((anterior) => ({
                          ...anterior,
                          id_profesor: idProf,
                          nombre_profesor: encontrado?.nombre ?? "",
                        }));
                      }}
                      disabled={registrandoRetiro}
                    >
                      <option value={0}>Seleccioná profesor...</option>
                      {profesoresGrupos.map((prof) => (
                        <option
                          key={prof.id_profesor}
                          value={prof.id_profesor}
                        >
                          {prof.nombre} (#{prof.id_profesor})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="ID del profesor"
                      value={formularioPlanilla.id_profesor || ""}
                      onChange={(e) =>
                        actualizarCampoPlanilla(
                          "id_profesor",
                          Number(e.target.value)
                        )
                      }
                      disabled={registrandoRetiro}
                    />
                  )}
                </div>

                <div>
                  <span>Fecha y hora de retiro</span>
                  <input
                    type="datetime-local"
                    value={formularioPlanilla.fecha_hora}
                    onChange={(e) =>
                      actualizarCampoPlanilla("fecha_hora", e.target.value)
                    }
                    disabled={registrandoRetiro}
                  />
                </div>

                <div>
                  <span>Observaciones</span>
                  <input
                    type="text"
                    placeholder="Ej: Retiro anticipado con autorización"
                    value={formularioPlanilla.observaciones}
                    onChange={(e) =>
                      actualizarCampoPlanilla(
                        "observaciones",
                        e.target.value
                      )
                    }
                    disabled={registrandoRetiro}
                  />
                </div>

              </div>

              <div className="restriction-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleRegistrarConstanciaRetiro()}
                  disabled={registrandoRetiro}
                >
                  {registrandoRetiro
                    ? "Registrando constancia..."
                    : "✅ Dejar constancia y registrar retiro"}
                </button>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setPlanillaSeleccionada(null);
                    setFormularioPlanilla((anterior) => ({
                      ...anterior,
                      fecha_hora: obtenerFechaHoraLocalInput(),
                      observaciones: "",
                    }));
                  }}
                  disabled={registrandoRetiro}
                >
                  Limpiar campos
                </button>
              </div>

              {/* VISTA PREVIA DE LA PLANILLA OFICIAL */}
              <article className="dashboard-card">

                <div className="card-header">
                  <div>
                    <h3>
                      {planillaSeleccionada?.titulo ||
                        "CONSTANCIA DE RETIRO DE ALUMNO MENOR DE EDAD"}
                    </h3>
                    <p>
                      {planillaSeleccionada?.academia || "New Era Academy"}
                      {planillaSeleccionada?.retiro?.id_retiro
                        ? ` · Constancia Oficial #${planillaSeleccionada.retiro.id_retiro}`
                        : " · Vista previa de constancia"}
                    </p>
                  </div>
                </div>

                <div className="student-info-grid">

                  <div>
                    <span>Alumno menor de edad</span>
                    <strong>
                      {planillaSeleccionada?.retiro
                        ? `${planillaSeleccionada.retiro.nombre_alumno} ${planillaSeleccionada.retiro.apellido_alumno}`
                        : nombreCompleto}
                    </strong>
                  </div>

                  <div>
                    <span>DNI del alumno</span>
                    <strong>
                      {planillaSeleccionada?.retiro?.dni_alumno ||
                        formularioPlanilla.dni_alumno ||
                        "-"}
                    </strong>
                  </div>

                  <div>
                    <span>Fecha y hora</span>
                    <strong>
                      {planillaSeleccionada?.retiro?.fecha_hora
                        ? formatearFechaHora(
                            planillaSeleccionada.retiro.fecha_hora
                          )
                        : formatearFechaHora(formularioPlanilla.fecha_hora)}
                    </strong>
                  </div>

                  <div>
                    <span>Adulto que retira</span>
                    <strong>
                      {planillaSeleccionada?.retiro
                        ? `${planillaSeleccionada.retiro.nombre_autorizado} ${planillaSeleccionada.retiro.apellido_autorizado}`
                        : `${formularioPlanilla.nombre_autorizado} ${formularioPlanilla.apellido_autorizado}`.trim() ||
                          "-"}
                    </strong>
                  </div>

                  <div>
                    <span>DNI del adulto</span>
                    <strong>
                      {planillaSeleccionada?.retiro?.dni_autorizado ||
                        formularioPlanilla.dni_autorizado ||
                        "-"}
                    </strong>
                  </div>

                  <div>
                    <span>Parentesco</span>
                    <strong>
                      {planillaSeleccionada?.retiro?.parentesco ||
                        formularioPlanilla.parentesco ||
                        "-"}
                    </strong>
                  </div>

                  <div>
                    <span>Docente responsable</span>
                    <strong>
                      {planillaSeleccionada?.retiro
                        ? `${planillaSeleccionada.retiro.nombre_profesor} ${planillaSeleccionada.retiro.apellido_profesor}`
                        : formularioPlanilla.nombre_profesor ||
                          (formularioPlanilla.id_profesor
                            ? `Profesor #${formularioPlanilla.id_profesor}`
                            : "-")}
                    </strong>
                  </div>

                  <div>
                    <span>Observaciones</span>
                    <strong>
                      {planillaSeleccionada?.retiro?.observaciones ||
                        formularioPlanilla.observaciones ||
                        "Sin observaciones"}
                    </strong>
                  </div>

                </div>

                <p>
                  Por medio de la presente dejo constancia formal de haber
                  retirado al alumno menor de edad indicado en esta planilla de{" "}
                  <strong>New Era Academy</strong>, habiendo acreditado mi
                  identidad y autorización vigente ante el docente responsable.
                </p>

                <div className="student-info-grid">
                  <div>
                    <span>Firma y aclaración del adulto que retira</span>
                    <strong>______________________________</strong>
                  </div>

                  <div>
                    <span>Firma del profesor / institución</span>
                    <strong>______________________________</strong>
                  </div>
                </div>

              </article>

            </div>
          </section>
        )}

        {/* =================================================
            HISTORIAL DE RETIROS
        ================================================= */}

        {seccion === "historial-retiros" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Historial de retiros</h3>
                  <p>
                    Consultá los registros de las personas que te
                    retiraron de la academia.
                  </p>
                </div>

                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setSeccion("planilla-retiro")}
                  >
                    📝 Nueva constancia
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void cargarHistorialRetiros()}
                    disabled={loadingRetiros}
                  >
                    {loadingRetiros ? "Actualizando..." : "Actualizar"}
                  </button>
                </div>
              </div>

              {loadingRetiros ? (
                <div className="empty-state">
                  <p>Cargando historial...</p>
                </div>
              ) : errorRetiros ? (
                <div className="dashboard-warning" role="alert">
                  {errorRetiros}
                </div>
              ) : historialRetiros.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">🕒</div>
                  <h3>Sin retiros registrados</h3>
                  <p>
                    Todavía no hay registros de retiros asociados a tu alumno.
                  </p>
                </div>
              ) : (
                <div className="attendance-table-wrapper">

                  <table className="attendance-table">

                    <thead>
                      <tr>
                        <th>Fecha y hora</th>
                        <th>Persona que retiró</th>
                        <th>DNI</th>
                        <th>Parentesco</th>
                        <th>Profesor</th>
                        <th>Constancia</th>
                      </tr>
                    </thead>

                    <tbody>
                      {historialRetiros.map((retiro) => (
                        <tr key={retiro.id_retiro}>

                          <td>
                            {formatearFechaHora(retiro.fecha_hora)}
                          </td>

                          <td>
                            {retiro.nombre_autorizado}{" "}
                            {retiro.apellido_autorizado}
                          </td>

                          <td>{retiro.dni_autorizado}</td>

                          <td>{retiro.parentesco || "-"}</td>

                          <td>
                            {retiro.nombre_profesor}{" "}
                            {retiro.apellido_profesor}
                          </td>

                          <td>
                            <button
                              type="button"
                              className="secondary-button"
                              disabled={loadingPlanilla}
                              onClick={() =>
                                void handleVerPlanillaRetiro(retiro.id_retiro)
                              }
                            >
                              {loadingPlanilla
                                ? "Cargando..."
                                : "📝 Ver planilla"}
                            </button>
                          </td>

                        </tr>
                      ))}
                    </tbody>

                  </table>
                </div>
              )}

            </div>
          </section>
        )}

        {/* =================================================
            CUOTAS
        ================================================= */}

        {seccion === "cuotas" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Mis cuotas</h3>
                  <p>
                    Consultá tus cuotas mensuales y realizá tus pagos.
                  </p>
                </div>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void actualizarEstadoPago()}
                  disabled={loadingCuotas || loadingAcceso}
                >
                  {loadingCuotas || loadingAcceso
                    ? "Actualizando..."
                    : "Actualizar"}
                </button>
              </div>

              {loadingCuotas ? (
                <div className="empty-state">
                  <p>Cargando cuotas...</p>
                </div>
              ) : errorCuotas ? (
                <div className="dashboard-warning" role="alert">
                  {errorCuotas}
                </div>
              ) : cuotas.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">💳</div>
                  <h3>Todavía no tenés cuotas registradas</h3>
                  <p>
                    Tu acceso académico está habilitado. Cuando se emita tu
                    primera cuota mensual, vas a poder consultarla y pagarla
                    desde acá.
                  </p>
                </div>
              ) : (
                <div className="payment-history">

                  <h3>Historial mensual</h3>

                  {cuotas
                    .slice()
                    .sort((a, b) => {
                      const fechaA = new Date(
                        a.fecha_vencimiento ??
                        a.vencimiento ??
                        a.fecha_pago ??
                        ""
                      ).getTime();

                      const fechaB = new Date(
                        b.fecha_vencimiento ??
                        b.vencimiento ??
                        b.fecha_pago ??
                        ""
                      ).getTime();

                      return (
                        (Number.isNaN(fechaB) ? 0 : fechaB) -
                        (Number.isNaN(fechaA) ? 0 : fechaA)
                      );
                    })
                    .map((cuota) => {

                      const idCuota = obtenerIdValido(
                        cuota.id_cuota
                      );

                      const estado = String(
                        cuota.estado ?? ""
                      ).trim().toLowerCase();

                      const pagada =
                        [
                          "pagado",
                          "pagada",
                          "paga",
                          "paid",
                          "aprobado",
                          "aprobada",
                        ].includes(estado) ||
                        Boolean(cuota.fecha_pago);

                      const monto =
                        cuota.monto ??
                        cuota.precio ??
                        cuota.paquete?.precio;

                      const vencimiento =
                        cuota.fecha_vencimiento ??
                        cuota.vencimiento;

                      return (
                        <div
                          className="payment-item"
                          key={idCuota ?? cuota.id_cuota}
                        >

                          <div>

                            <strong
                              style={{ textTransform: "capitalize" }}
                            >
                              {obtenerMensajeCuota(cuota)}
                            </strong>

                            <span>
                              {pagada
                                ? "Pago registrado"
                                : vencimiento
                                  ? `Vencimiento: ${formatearFecha(vencimiento)}`
                                  : "Pago pendiente"}
                              {" · "}
                              {formatearMoneda(monto)}
                            </span>

                            {cuota.saldo_pendiente !== null &&
                              cuota.saldo_pendiente !== undefined && (
                                <span>
                                  Saldo pendiente:{" "}
                                  {formatearMoneda(cuota.saldo_pendiente)}
                                </span>
                              )}

                          </div>

                          {pagada ? (
                            <span className="payment-paid">
                              Pagado
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="primary-button"
                              disabled={
                                idCuota === null ||
                                pagandoCuota === idCuota
                              }
                              onClick={() => {
                                if (idCuota !== null) {
                                  void handlePagarCuota(idCuota);
                                }
                              }}
                            >
                              {pagandoCuota === idCuota
                                ? "Procesando..."
                                : idCuota === null
                                  ? "Cuota inválida"
                                  : "Pagar"}
                            </button>
                          )}

                        </div>
                      );
                    })}

                </div>
              )}

              {/* ESTADO DE ACCESO */}

              <div className="dashboard-card">

                <div className="card-header">
                  <div>
                    <h3>Estado de acceso académico</h3>
                    <p>
                      Comprobá si tus pagos ya fueron acreditados.
                    </p>
                  </div>
                </div>

                <div>
                  <strong>
                    {accesoPermitido === true
                      ? "Acceso habilitado"
                      : accesoPermitido === false
                        ? "Acceso restringido"
                        : "Estado sin verificar"}
                  </strong>
                </div>

                {accesoPermitido === true && cuotas.length === 0 && (
                  <p>
                    No tenés cuotas registradas todavía; podés usar el panel
                    con normalidad.
                  </p>
                )}

                {accesoPermitido === false && (
                  <p>
                    {mensajeAcceso ||
                      motivoAcceso ||
                      "Tenés una cuota vencida pendiente de pago."}
                  </p>
                )}

                {accesoPermitido === null && errorAcceso && (
                  <p role="alert">{errorAcceso}</p>
                )}

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void actualizarEstadoPago()}
                  disabled={loadingAcceso || loadingCuotas}
                >
                  {loadingAcceso
                    ? "Verificando..."
                    : "Verificar nuevamente"}
                </button>

              </div>

            </div>
          </section>
        )}

        {/* =================================================
            PERFIL
        ================================================= */}

        {seccion === "perfil" && (
          <section className="dashboard-section">

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Mi perfil</h3>
                  <p>Información personal</p>
                </div>
              </div>

              <div className="profile-header">

                <div className="profile-avatar">
                  {nombreAlumno.charAt(0).toUpperCase()}
                </div>

                <div>
                  <h2>{nombreCompleto}</h2>
                  <p>Alumno</p>
                </div>

              </div>

              <div className="student-info-grid">

                <div>
                  <span>Nombre</span>
                  <strong>{nombreAlumno}</strong>
                </div>

                <div>
                  <span>Apellido</span>
                  <strong>{apellidoAlumno}</strong>
                </div>

                <div>
                  <span>Usuario</span>
                  <strong>
                    {usuario?.username ?? usuario?.email ?? "-"}
                  </strong>
                </div>

                <div>
                  <span>ID de alumno</span>
                  <strong>{idAlumno ?? "-"}</strong>
                </div>

              </div>

            </div>

            {/* AGREGAR Y VER PERSONAS AUTORIZADAS */}

            <div className="dashboard-card">

              <div className="card-header">
                <div>
                  <h3>Agregar persona autorizada</h3>
                  <p>
                    Registrá los datos del adulto autorizado para retirar al
                    alumno de la academia.
                  </p>
                </div>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void cargarPersonasAutorizadas()}
                  disabled={loadingPersonasAutorizadas}
                >
                  {loadingPersonasAutorizadas
                    ? "Actualizando..."
                    : "Actualizar listado"}
                </button>
              </div>

              <div className="student-info-grid">

                <div>
                  <span>Nombre *</span>
                  <input
                    type="text"
                    placeholder="Ej: María"
                    value={nuevaPersonaAutorizada.nombre}
                    onChange={(e) =>
                      actualizarCampoNuevaPersona("nombre", e.target.value)
                    }
                    disabled={guardandoPersonaAutorizada}
                  />
                </div>

                <div>
                  <span>Apellido *</span>
                  <input
                    type="text"
                    placeholder="Ej: González"
                    value={nuevaPersonaAutorizada.apellido}
                    onChange={(e) =>
                      actualizarCampoNuevaPersona("apellido", e.target.value)
                    }
                    disabled={guardandoPersonaAutorizada}
                  />
                </div>

                <div>
                  <span>DNI *</span>
                  <input
                    type="text"
                    placeholder="Ej: 30123456"
                    value={nuevaPersonaAutorizada.dni}
                    onChange={(e) =>
                      actualizarCampoNuevaPersona("dni", e.target.value)
                    }
                    disabled={guardandoPersonaAutorizada}
                  />
                </div>

                <div>
                  <span>Parentesco / Vínculo</span>
                  <input
                    type="text"
                    placeholder="Ej: Madre, Padre, Tío/a..."
                    value={nuevaPersonaAutorizada.parentesco}
                    onChange={(e) =>
                      actualizarCampoNuevaPersona(
                        "parentesco",
                        e.target.value
                      )
                    }
                    disabled={guardandoPersonaAutorizada}
                  />
                </div>

                <div>
                  <span>Teléfono</span>
                  <input
                    type="text"
                    placeholder="Ej: 2364123456"
                    value={nuevaPersonaAutorizada.telefono}
                    onChange={(e) =>
                      actualizarCampoNuevaPersona("telefono", e.target.value)
                    }
                    disabled={guardandoPersonaAutorizada}
                  />
                </div>

              </div>

              <div className="restriction-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleAgregarPersonaAutorizada()}
                  disabled={guardandoPersonaAutorizada}
                >
                  {guardandoPersonaAutorizada
                    ? "Guardando persona autorizada..."
                    : "➕ Guardar persona autorizada"}
                </button>
              </div>

              {errorPersonasAutorizadas && (
                <div className="dashboard-warning" role="alert">
                  {errorPersonasAutorizadas}
                </div>
              )}

              {loadingPersonasAutorizadas ? (
                <div className="empty-state">
                  <p>Cargando personas autorizadas registradas...</p>
                </div>
              ) : personasAutorizadas.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">👨‍👩‍👧</div>
                  <h3>Sin personas autorizadas registradas</h3>
                  <p>
                    Completá los datos de arriba para agregar a la primera
                    persona autorizada.
                  </p>
                </div>
              ) : (
                <div className="groups-grid">
                  {personasAutorizadas.map((persona) => (
                    <article
                      className="group-card"
                      key={persona.id_autorizada}
                    >
                      <div className="group-card-header">
                        <span>Persona autorizada</span>
                        <span>Activa</span>
                      </div>

                      <h3>
                        {persona.nombre} {persona.apellido}
                      </h3>

                      <p>
                        <strong>DNI:</strong> {persona.dni}
                      </p>

                      <p>
                        <strong>Parentesco:</strong>{" "}
                        {persona.parentesco || "No especificado"}
                      </p>

                      <p>
                        <strong>Teléfono:</strong>{" "}
                        {persona.telefono || "No informado"}
                      </p>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          seleccionarPersonaAutorizadaPlanilla(
                            Number(persona.id_autorizada)
                          );
                          setSeccion("planilla-retiro");
                        }}
                      >
                        📝 Usar en planilla de retiro
                      </button>
                    </article>
                  ))}
                </div>
              )}

            </div>

          </section>
        )}

      </main>
    </div>
  );
}