import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";

import {
    obtenerProfesorPorUsuario,
    obtenerMiCuentaMP,
    guardarMiAliasMP,
} from "../services/profesores.service";

import {
    crearGrupo,
    obtenerAlumnosPorClase,
    obtenerClasesProfesor,
    obtenerGruposProfesor,
    obtenerAlumnosPorGrupo,
    type AlumnoClase,
    type Clase,
    type Grupo,
} from "../services/grupos.service";

import {
    obtenerAsistenciaAlumnoClase,
    registrarAsistencia,
    type Asistencia,
} from "../services/asistencia.service";

import { obtenerDisciplinas } from "../services/disciplinas.service";
import { obtenerHorariosGrupo } from "../services/horarios.service";

import {
    obtenerLiquidacionesProfesor,
    type LiquidacionProfesor,
} from "../services/liquidaciones.service";

import {
    crearBoletin,
    obtenerBoletinesProfesor,
    type Boletin,
    type CrearBoletin,
} from "../services/botelines.service";

import "./ProfesoresDashboard.css";

// ============================================================
// TIPOS
// ============================================================

type Seccion =
    | "inicio"
    | "grupos"
    | "clases"
    | "alumnos"
    | "asistencias"
    | "boletines"
    | "liquidaciones"
    | "perfil";

type ErrorHttp = {
    message?: string;
    response?: {
        status?: number;
        data?: {
            message?: unknown;
            error?: unknown;
            errors?: unknown;
            details?: unknown;
        };
    };
};

// ============================================================
// FUNCIONES AUXILIARES
// ============================================================

const esIdValido = (valor: unknown): valor is number =>
    typeof valor === "number" &&
    Number.isInteger(valor) &&
    valor > 0;

/**
- Extrae la asistencia independientemente de si el servicio
- devuelve directamente el objeto o una respuesta con data.
 */
const extraerAsistencia = (respuesta: unknown): Asistencia | null => {
    if (Array.isArray(respuesta)) {
        return respuesta.length > 0
            ? extraerAsistencia(respuesta[0])
            : null;
    }

    if (typeof respuesta !== "object" || respuesta === null) {
        return null;
    }

    const objeto = respuesta as Record<string, unknown>;

    if ("data" in objeto) {
        return extraerAsistencia(objeto.data);
    }

    const idAsistencia = Number(objeto.id_asistencia);
    const idAlumno = Number(objeto.id_alumno);
    const idClase = Number(objeto.id_clase);
    const estado = objeto.estado;

    if (
        !Number.isInteger(idAsistencia) ||
        idAsistencia <= 0 ||
        !Number.isInteger(idAlumno) ||
        idAlumno <= 0 ||
        !Number.isInteger(idClase) ||
        idClase <= 0 ||
        (estado !== "presente" && estado !== "ausente")
    ) {
        return null;
    }

    return {
        ...objeto,
        id_asistencia: idAsistencia,
        id_alumno: idAlumno,
        id_clase: idClase,
        estado,
    } as Asistencia;
};

/**
- Interpreta los errores habituales de Axios y NestJS.
- Prioriza los mensajes enviados por el backend.
 */
const obtenerMensajeError = (
    error: unknown,
    mensajePredeterminado: string,
): string => {
    const errorHttp = error as ErrorHttp;
    const data = errorHttp?.response?.data;

    const mensajes: string[] = [];

    const agregarMensaje = (valor: unknown): void => {
        if (typeof valor === "string" && valor.trim()) {
            mensajes.push(valor.trim());
            return;
        }

        if (Array.isArray(valor)) {
            valor.forEach(agregarMensaje);
            return;
        }

        if (valor && typeof valor === "object") {
            const objeto = valor as Record<string, unknown>;

            if (typeof objeto.message === "string") {
                agregarMensaje(objeto.message);
            } else if (typeof objeto.msg === "string") {
                agregarMensaje(objeto.msg);
            }
        }
    };

    agregarMensaje(data?.message);
    agregarMensaje(data?.errors);
    agregarMensaje(data?.details);

    const mensajesUnicos = [...new Set(mensajes)];

    if (mensajesUnicos.length > 0) {
        return mensajesUnicos.join("\n");
    }

    if (typeof data?.error === "string") {
        const errorBackend = data.error.trim();

        if (
            errorBackend &&
            errorBackend !== "Bad Request" &&
            errorBackend !== "Internal Server Error"
        ) {
            return errorBackend;
        }
    }

    switch (errorHttp?.response?.status) {
        case 400:
            return "Los datos enviados no son válidos. Revisá los campos e intentá nuevamente.";

        case 401:
            return "Tu sesión no es válida o expiró. Iniciá sesión nuevamente.";

        case 403:
            return "No tenés permisos para realizar esta acción.";

        case 404:
            return "No se encontró el recurso solicitado.";

        case 409:
            return "Existe un conflicto con los datos enviados. Verificá si el registro ya existe.";

        case 422:
            return "El servidor no pudo procesar los datos enviados.";

        case 500:
            return "Ocurrió un error interno en el servidor.";

        default:
            return errorHttp?.message || mensajePredeterminado;
    }
};

// ============================================================
// COMPONENTE PRINCIPAL
// ============================================================

const ProfesorDashboard = () => {
    const navigate = useNavigate();

    // ========================================================
    // USUARIO
    // ========================================================

    const [usuario, setUsuario] = useState<any>(null);

    // ========================================================
    // PROFESOR
    // ========================================================

    const [profesor, setProfesor] = useState<any>(null);
    const [idProfesor, setIdProfesor] = useState<number | null>(null);

    const [loadingProfesor, setLoadingProfesor] = useState(true);
    const [errorProfesor, setErrorProfesor] = useState("");

    // ========================================================
    // SECCIÓN
    // ========================================================

    const [seccion, setSeccion] = useState<Seccion>("inicio");

    // ========================================================
    // GRUPOS
    // ========================================================

    const [grupos, setGrupos] = useState<Grupo[]>([]);
    const [loadingGrupos, setLoadingGrupos] = useState(false);
    const [errorGrupos, setErrorGrupos] = useState("");

    // ========================================================
    // CREAR GRUPO
    // ========================================================

    const [mostrarFormularioGrupo, setMostrarFormularioGrupo] =
        useState(false);

    const [creandoGrupo, setCreandoGrupo] = useState(false);

    const [nuevoGrupo, setNuevoGrupo] = useState({
        id_disciplina: 1,
        nivel: "Principiante",
        cupo_max: 20,
        dia_semana: "lunes",
        hora_inicio: "18:00",
        hora_fin: "19:00",
    });

    // ========================================================
    // DISCIPLINAS
    // ========================================================

    const [disciplinas, setDisciplinas] = useState<any[]>([]);
    const [loadingDisciplinas, setLoadingDisciplinas] = useState(false);

    // ========================================================
    // CLASES
    // ========================================================

    const [clases, setClases] = useState<Clase[]>([]);
    const [loadingClases, setLoadingClases] = useState(false);
    const [errorClases, setErrorClases] = useState("");

    const [claseSeleccionada, setClaseSeleccionada] =
        useState<number | null>(null);

    // ========================================================
    // ALUMNOS
    // ========================================================

    const [alumnos, setAlumnos] = useState<AlumnoClase[]>([]);
    const [loadingAlumnos, setLoadingAlumnos] = useState(false);
    const [errorAlumnos, setErrorAlumnos] = useState("");

    // ========================================================
    // ASISTENCIAS
    // ========================================================

    const [asistencias, setAsistencias] = useState<
        Record<number, Asistencia | null>
    >({});

    const [loadingAsistencias, setLoadingAsistencias] = useState(false);

    const [guardandoAsistencia, setGuardandoAsistencia] =
        useState<number | null>(null);

    // ========================================================
    // HORARIOS
    // ========================================================

    const [horariosGrupo, setHorariosGrupo] = useState<
        Record<number, any[]>
    >({});

    const [loadingHorarios, setLoadingHorarios] = useState(false);

    // ========================================================
    // ALUMNOS POR GRUPO
    // ========================================================

    const [alumnosPorGrupo, setAlumnosPorGrupo] = useState<
        Record<number, AlumnoClase[]>
    >({});

    const [loadingAlumnosGrupos, setLoadingAlumnosGrupos] =
        useState(false);

    // ========================================================
    // BOLETINES POR ALUMNO
    // ========================================================

    const [boletines, setBoletines] = useState<Boletin[]>([]);
    const [loadingBoletines, setLoadingBoletines] = useState(false);
    const [errorBoletines, setErrorBoletines] = useState("");
    const [creandoBoletin, setCreandoBoletin] = useState(false);

    const [nuevoBoletin, setNuevoBoletin] = useState({
        id_alumno: 0,
        id_grupo: 0,
        id_periodo: 1,
        anio: new Date().getFullYear(),
        fecha_evaluacion: new Date().toISOString().slice(0, 10),
        observaciones: "",
    });

    // ========================================================
    // LIQUIDACIONES
    // ========================================================

    const [liquidaciones, setLiquidaciones] = useState<
        LiquidacionProfesor[]
    >([]);

    // ========================================================
    // DATOS DE COBRO - MERCADO PAGO
    // ========================================================

    const [aliasMP, setAliasMP] = useState("");
    const [aliasMPGuardado, setAliasMPGuardado] = useState("");

    const [loadingCuentaMP, setLoadingCuentaMP] = useState(false);
    const [guardandoAliasMP, setGuardandoAliasMP] = useState(false);

    const [errorCuentaMP, setErrorCuentaMP] = useState("");

    const [loadingLiquidaciones, setLoadingLiquidaciones] =
        useState(false);

    const [errorLiquidaciones, setErrorLiquidaciones] = useState("");

    // ========================================================
    // ALERTAS
    // ========================================================

    const mostrarExito = async (
        titulo: string,
        texto: string,
    ): Promise<void> => {
        await Swal.fire({
            icon: "success",
            title: titulo,
            text: texto,
            confirmButtonText: "Aceptar",
        });
    };

    const mostrarError = async (
        titulo: string,
        texto: string,
    ): Promise<void> => {
        await Swal.fire({
            icon: "error",
            title: titulo,
            text: texto,
            confirmButtonText: "Aceptar",
            confirmButtonColor: "#d33",
        });
    };

    // ========================================================
    // OBTENER USUARIO
    // ========================================================

    const obtenerIdUsuario = (): number | null => {
        const usuarioGuardado = localStorage.getItem("usuario");

        if (!usuarioGuardado) {
            return null;
        }

        try {
            const usuarioParseado = JSON.parse(usuarioGuardado);

            setUsuario(usuarioParseado);

            const id =
                usuarioParseado.id_usuario ??
                usuarioParseado.idUsuario ??
                usuarioParseado.id;

            const idNumero = Number(id);

            if (!esIdValido(idNumero)) {
                return null;
            }

            return idNumero;
        } catch (error) {
            console.error("Error leyendo usuario:", error);
            return null;
        }
    };

    // ========================================================
    // CERRAR SESIÓN
    // ========================================================

    const cerrarSesion = (): void => {
        localStorage.removeItem("usuario");
        localStorage.removeItem("token");
        navigate("/login");
    };

    // ========================================================
    // CARGAR PROFESOR
    // ========================================================

    const cargarProfesor = async (): Promise<void> => {
        try {
            setLoadingProfesor(true);
            setErrorProfesor("");

            const idUsuario = obtenerIdUsuario();

            if (!idUsuario) {
                setErrorProfesor(
                    "No se pudo obtener el usuario. Iniciá sesión nuevamente.",
                );

                setIdProfesor(null);
                return;
            }

            const datos = await obtenerProfesorPorUsuario(idUsuario);

            console.log("PROFESOR OBTENIDO:", datos);

            setProfesor(datos);

            const id = Number(datos?.id_profesor);

            if (esIdValido(id)) {
                setIdProfesor(id);
            } else {
                setIdProfesor(null);
                setErrorProfesor(
                    "No se pudo obtener el ID del profesor.",
                );
            }
        } catch (error: unknown) {
            console.error("Error obteniendo profesor:", error);

            setErrorProfesor(
                obtenerMensajeError(
                    error,
                    "No se pudo cargar la información del profesor.",
                ),
            );
        } finally {
            setLoadingProfesor(false);
        }
    };

    // ========================================================
    // CARGAR DISCIPLINAS
    // ========================================================

    const cargarDisciplinas = async (): Promise<void> => {
        try {
            setLoadingDisciplinas(true);

            const datos = await obtenerDisciplinas();

            console.log("DISCIPLINAS:", datos);

            setDisciplinas(Array.isArray(datos) ? datos : []);
        } catch (error: unknown) {
            console.error("Error obteniendo disciplinas:", error);

            setDisciplinas([]);

            await mostrarError(
                "Error al cargar disciplinas",
                obtenerMensajeError(
                    error,
                    "No se pudieron cargar las disciplinas.",
                ),
            );
        } finally {
            setLoadingDisciplinas(false);
        }
    };

    // ========================================================
    // CARGAR GRUPOS
    // ========================================================

    const cargarGrupos = async (): Promise<void> => {
        if (!idProfesor) return;

        try {
            setLoadingGrupos(true);
            setErrorGrupos("");

            const datos = await obtenerGruposProfesor(idProfesor);

            console.log("GRUPOS DEL PROFESOR:", datos);

            setGrupos(Array.isArray(datos) ? datos : []);
        } catch (error: unknown) {
            console.error("Error obteniendo grupos:", error);

            const mensaje = obtenerMensajeError(
                error,
                "No se pudieron cargar tus grupos.",
            );

            setErrorGrupos(mensaje);
            setGrupos([]);
        } finally {
            setLoadingGrupos(false);
        }
    };

    // ========================================================
    // CARGAR CLASES
    // ========================================================

    const cargarClases = async (): Promise<void> => {
        if (!idProfesor) return;

        try {
            setLoadingClases(true);
            setErrorClases("");

            const datos = await obtenerClasesProfesor(idProfesor);

            console.log("CLASES DEL PROFESOR:", datos);

            setClases(Array.isArray(datos) ? datos : []);
        } catch (error: unknown) {
            console.error("Error obteniendo clases:", error);

            const mensaje = obtenerMensajeError(
                error,
                "No se pudieron cargar tus clases.",
            );

            setErrorClases(mensaje);
            setClases([]);
        } finally {
            setLoadingClases(false);
        }
    };

    // ========================================================
    // CARGAR Y CREAR BOLETINES POR ALUMNO
    // ========================================================

    const cargarBoletines = async (): Promise<void> => {
        if (!idProfesor || !esIdValido(idProfesor)) {
            setBoletines([]);
            setErrorBoletines("No se pudo identificar al profesor.");
            return;
        }

        try {
            setLoadingBoletines(true);
            setErrorBoletines("");

            const datos = await obtenerBoletinesProfesor(idProfesor);
            setBoletines(Array.isArray(datos) ? datos : []);
        } catch (error: unknown) {
            console.error("Error obteniendo boletines:", error);
            setBoletines([]);
            setErrorBoletines(
                obtenerMensajeError(
                    error,
                    "No se pudieron cargar los boletines.",
                ),
            );
        } finally {
            setLoadingBoletines(false);
        }
    };

    const cambiarDatoBoletin = (
        campo: keyof typeof nuevoBoletin,
        valor: string | number,
    ): void => {
        setNuevoBoletin((anterior) => ({
            ...anterior,
            [campo]: valor,
        }));
    };

    const ejecutarCrearBoletin = async (): Promise<void> => {
        if (!idProfesor || !esIdValido(idProfesor)) {
            await mostrarError(
                "Error",
                "No se pudo obtener el ID del profesor.",
            );
            return;
        }

        const alumnoId = Number(nuevoBoletin.id_alumno);
        const grupoId = Number(nuevoBoletin.id_grupo);
        const periodoId = Number(nuevoBoletin.id_periodo);
        const anioNumero = Number(nuevoBoletin.anio);

        if (!esIdValido(alumnoId)) {
            await mostrarError(
                "Alumno requerido",
                "Seleccioná o ingresá un alumno válido para crear el boletín.",
            );
            return;
        }

        if (!esIdValido(grupoId)) {
            await mostrarError(
                "Grupo requerido",
                "Seleccioná o ingresá un grupo válido.",
            );
            return;
        }

        if (!esIdValido(periodoId)) {
            await mostrarError(
                "Período requerido",
                "Ingresá un ID de período válido mayor que 0.",
            );
            return;
        }

        if (!Number.isInteger(anioNumero) || anioNumero < 2000 || anioNumero > 2100) {
            await mostrarError(
                "Año inválido",
                "Ingresá un año válido.",
            );
            return;
        }

        try {
            setCreandoBoletin(true);
            setErrorBoletines("");

            const payload: CrearBoletin = {
                id_alumno: alumnoId,
                id_grupo: grupoId,
                id_profesor: idProfesor,
                id_periodo: periodoId,
                anio: anioNumero,
                ...(nuevoBoletin.fecha_evaluacion
                    ? { fecha_evaluacion: nuevoBoletin.fecha_evaluacion }
                    : {}),
                ...(nuevoBoletin.observaciones.trim()
                    ? { observaciones: nuevoBoletin.observaciones.trim() }
                    : {}),
            };

            await crearBoletin(payload);

            setNuevoBoletin((anterior) => ({
                ...anterior,
                observaciones: "",
            }));

            await cargarBoletines();

            await mostrarExito(
                "Boletín creado",
                "El boletín del alumno se registró correctamente.",
            );
        } catch (error: unknown) {
            console.error("Error creando boletín:", error);

            await mostrarError(
                "No se pudo crear el boletín",
                obtenerMensajeError(
                    error,
                    "Ocurrió un error al registrar el boletín.",
                ),
            );
        } finally {
            setCreandoBoletin(false);
        }
    };

    // ========================================================
    // CARGAR DATOS DE COBRO DEL PROFESOR
    // ========================================================

    const cargarCuentaMP = async (): Promise<void> => {
        try {
            setLoadingCuentaMP(true);
            setErrorCuentaMP("");

            const cuenta = await obtenerMiCuentaMP();

            const alias = cuenta?.alias_mp ?? "";

            setAliasMP(alias);
            setAliasMPGuardado(alias);
        } catch (error: unknown) {
            console.error("Error obteniendo cuenta de Mercado Pago:", error);

            setErrorCuentaMP(
                obtenerMensajeError(
                    error,
                    "No se pudieron cargar tus datos de cobro.",
                ),
            );
        } finally {
            setLoadingCuentaMP(false);
        }
    };

    // ========================================================
    // GUARDAR ALIAS DE MERCADO PAGO
    // ========================================================

    const ejecutarGuardarAliasMP = async (): Promise<void> => {
        const aliasNormalizado = aliasMP.trim();

        if (!aliasNormalizado) {
            await mostrarError(
                "Alias obligatorio",
                "Ingresá tu alias de Mercado Pago para continuar.",
            );
            return;
        }

        if (aliasNormalizado.length > 100) {
            await mostrarError(
                "Alias demasiado largo",
                "El alias no puede superar los 100 caracteres.",
            );
            return;
        }

        try {
            setGuardandoAliasMP(true);
            setErrorCuentaMP("");

            const respuesta = await guardarMiAliasMP(aliasNormalizado);

            const aliasGuardado = respuesta.alias_mp;

            setAliasMP(aliasGuardado);
            setAliasMPGuardado(aliasGuardado);

            await mostrarExito(
                "Datos de cobro actualizados",
                "Tu alias de Mercado Pago se guardó correctamente.",
            );
        } catch (error: unknown) {
            console.error("Error guardando alias de Mercado Pago:", error);

            await mostrarError(
                "No se pudo guardar el alias",
                obtenerMensajeError(
                    error,
                    "Ocurrió un error al guardar tus datos de cobro.",
                ),
            );
        } finally {
            setGuardandoAliasMP(false);
        }
    };

    const cargarLiquidaciones = async (): Promise<void> => {
        if (!idProfesor || !esIdValido(idProfesor)) {
            setLiquidaciones([]);
            setErrorLiquidaciones(
                "No se pudo identificar al profesor.",
            );
            return;
        }

        try {
            setLoadingLiquidaciones(true);
            setErrorLiquidaciones("");

            const datos = await obtenerLiquidacionesProfesor(idProfesor);

            console.log("LIQUIDACIONES DEL PROFESOR:", datos);

            setLiquidaciones(Array.isArray(datos) ? datos : []);
        } catch (error: unknown) {
            console.error("Error obteniendo liquidaciones:", error);

            setLiquidaciones([]);

            setErrorLiquidaciones(
                obtenerMensajeError(
                    error,
                    "No se pudieron cargar tus liquidaciones.",
                ),
            );
        } finally {
            setLoadingLiquidaciones(false);
        }
    };

    // ========================================================
    // CARGAR HORARIOS DE LOS GRUPOS
    // ========================================================

    const cargarHorariosGrupos = async (): Promise<void> => {
        if (grupos.length === 0) {
            setHorariosGrupo({});
            return;
        }

        try {
            setLoadingHorarios(true);

            const resultados = await Promise.all(
                grupos.map(async (grupo) => {
                    try {
                        const horarios = await obtenerHorariosGrupo(
                            grupo.id_grupo,
                        );

                        return {
                            idGrupo: grupo.id_grupo,
                            horarios: Array.isArray(horarios)
                                ? horarios
                                : [],
                        };
                    } catch (error: unknown) {
                        console.error(
                            `Error obteniendo horarios del grupo ${grupo.id_grupo}:`,
                            error,
                        );

                        return {
                            idGrupo: grupo.id_grupo,
                            horarios: [],
                        };
                    }
                }),
            );

            const mapa: Record<number, any[]> = {};

            resultados.forEach((resultado) => {
                mapa[resultado.idGrupo] = resultado.horarios;
            });

            setHorariosGrupo(mapa);
        } finally {
            setLoadingHorarios(false);
        }
    };

    // ========================================================
    // CARGAR ALUMNOS DE LOS GRUPOS
    // ========================================================

    const cargarAlumnosGrupos = async (): Promise<void> => {
        if (grupos.length === 0) {
            setAlumnosPorGrupo({});
            return;
        }

        try {
            setLoadingAlumnosGrupos(true);

            const resultados = await Promise.all(
                grupos.map(async (grupo) => {
                    try {
                        const alumnosGrupo = await obtenerAlumnosPorGrupo(
                            Number(grupo.id_grupo),
                        );

                        console.log(
                            `Alumnos del grupo ${grupo.id_grupo}:`,
                            alumnosGrupo,
                        );

                        return {
                            idGrupo: Number(grupo.id_grupo),
                            alumnos: Array.isArray(alumnosGrupo)
                                ? alumnosGrupo
                                : [],
                        };
                    } catch (error: unknown) {
                        console.error(
                            `Error obteniendo alumnos del grupo ${grupo.id_grupo}:`,
                            error,
                        );

                        return {
                            idGrupo: Number(grupo.id_grupo),
                            alumnos: [],
                        };
                    }
                }),
            );

            const mapa: Record<number, AlumnoClase[]> = {};

            resultados.forEach(({ idGrupo, alumnos }) => {
                mapa[idGrupo] = alumnos;
            });

            console.log("Mapa de alumnos por grupo:", mapa);

            setAlumnosPorGrupo(mapa);
        } finally {
            setLoadingAlumnosGrupos(false);
        }
    };

    // ========================================================
    // CARGAR ALUMNOS Y ASISTENCIAS DE UNA CLASE
    // ========================================================

    const cargarAlumnosClase = async (
        idClase: number,
    ): Promise<void> => {
        if (!esIdValido(Number(idClase))) {
            await mostrarError(
                "Error",
                "El ID de la clase no es válido.",
            );
            return;
        }

        try {
            setLoadingAlumnos(true);
            setLoadingAsistencias(true);
            setErrorAlumnos("");
            setClaseSeleccionada(Number(idClase));

            setAlumnos([]);
            setAsistencias({});

            const data = await obtenerAlumnosPorClase(Number(idClase));

            const alumnosClase: AlumnoClase[] = Array.isArray(data)
                ? data
                : [];

            console.log("ALUMNOS DE LA CLASE:", alumnosClase);

            setAlumnos(alumnosClase);

            const resultados = await Promise.all(
                alumnosClase.map(async (alumno) => {
                    const idAlumno = Number(alumno.id_alumno);

                    if (!esIdValido(idAlumno)) {
                        return {
                            idAlumno: 0,
                            asistencia: null,
                            error: null,
                        };
                    }

                    try {
                        const respuesta =
                            await obtenerAsistenciaAlumnoClase(
                                idAlumno,
                                Number(idClase),
                            );

                        return {
                            idAlumno,
                            asistencia: extraerAsistencia(respuesta),
                            error: null,
                        };
                    } catch (error: unknown) {
                        console.error(
                            `Error obteniendo asistencia del alumno ${idAlumno}:`,
                            error,
                        );

                        return {
                            idAlumno,
                            asistencia: null,
                            error,
                        };
                    }
                }),
            );

            const mapa: Record<number, Asistencia | null> = {};
            const erroresConsulta: string[] = [];

            resultados.forEach((resultado) => {
                if (resultado.idAlumno > 0) {
                    mapa[resultado.idAlumno] = resultado.asistencia;
                }

                if (resultado.error) {
                    erroresConsulta.push(
                        obtenerMensajeError(
                            resultado.error,
                            `No se pudo consultar la asistencia del alumno ${resultado.idAlumno}.`,
                        ),
                    );
                }
            });

            setAsistencias(mapa);

            if (erroresConsulta.length > 0) {
                const erroresUnicos = [
                    ...new Set(erroresConsulta),
                ];

                setErrorAlumnos(
                    `No se pudieron consultar algunas asistencias:\n${erroresUnicos.join("\n")}`,
                );
            }
        } catch (error: unknown) {
            console.error("Error obteniendo alumnos:", error);

            const mensaje = obtenerMensajeError(
                error,
                "No se pudieron cargar los alumnos de esta clase.",
            );

            setErrorAlumnos(mensaje);

            await mostrarError(
                "Error al cargar la clase",
                mensaje,
            );
        } finally {
            setLoadingAlumnos(false);
            setLoadingAsistencias(false);
        }
    };

    // ========================================================
    // REGISTRAR ASISTENCIA
    // ========================================================

    const guardarAsistencia = async (
        idAlumno: number,
        idClase: number,
        estado: string,
    ): Promise<void> => {
        const alumnoId = Number(idAlumno);
        const claseId = Number(idClase);

        if (!esIdValido(alumnoId)) {
            await mostrarError(
                "Error",
                "El ID del alumno debe ser un número entero mayor que 0.",
            );
            return;
        }

        if (!esIdValido(claseId)) {
            await mostrarError(
                "Error",
                "El ID de la clase debe ser un número entero mayor que 0.",
            );
            return;
        }

        if (!["presente", "ausente"].includes(estado)) {
            await mostrarError(
                "Error",
                "El estado de asistencia no es válido.",
            );
            return;
        }

        if (asistencias[alumnoId]) {
            await mostrarError(
                "Asistencia existente",
                "Este alumno ya tiene una asistencia registrada para la clase.",
            );
            return;
        }

        if (guardandoAsistencia !== null) {
            return;
        }

        try {
            setGuardandoAsistencia(alumnoId);

            await registrarAsistencia({
                id_alumno: alumnoId,
                id_clase: claseId,
                estado,
                observaciones: "",
            });

            const respuesta = await obtenerAsistenciaAlumnoClase(
                alumnoId,
                claseId,
            );

            const asistenciaGuardada = extraerAsistencia(respuesta);

            if (asistenciaGuardada) {
                setAsistencias((anteriores) => ({
                    ...anteriores,
                    [alumnoId]: asistenciaGuardada,
                }));
            } else {
                await cargarAlumnosClase(claseId);
            }

            await mostrarExito(
                "Asistencia registrada",
                `El alumno fue marcado como ${
                    estado === "presente" ? "presente" : "ausente"
                }.`,
            );
        } catch (error: unknown) {
            console.error("Error registrando asistencia:", error);

            await mostrarError(
                "No se pudo registrar la asistencia",
                obtenerMensajeError(
                    error,
                    "No se pudo registrar la asistencia.",
                ),
            );
        } finally {
            setGuardandoAsistencia(null);
        }
    };

    // ========================================================
    // CAMBIAR DATOS DEL GRUPO
    // ========================================================

    const cambiarDatoGrupo = (
        campo: string,
        valor: string | number,
    ): void => {
        setNuevoGrupo((anterior) => ({
            ...anterior,
            [campo]: valor,
        }));
    };

    // ========================================================
    // CREAR GRUPO
    // ========================================================

    const ejecutarCrearGrupo = async (): Promise<void> => {
        if (!idProfesor || !esIdValido(idProfesor)) {
            await mostrarError(
                "Error",
                "No se pudo obtener el ID del profesor.",
            );
            return;
        }

        if (!esIdValido(Number(nuevoGrupo.id_disciplina))) {
            await mostrarError(
                "Error",
                "Seleccioná una disciplina válida.",
            );
            return;
        }

        if (!nuevoGrupo.nivel.trim()) {
            await mostrarError(
                "Error",
                "Ingresá el nivel del grupo.",
            );
            return;
        }

        if (
            !Number.isInteger(Number(nuevoGrupo.cupo_max)) ||
            Number(nuevoGrupo.cupo_max) <= 0
        ) {
            await mostrarError(
                "Error",
                "El cupo máximo debe ser un número entero mayor que 0.",
            );
            return;
        }

        if (!nuevoGrupo.dia_semana) {
            await mostrarError(
                "Error",
                "Seleccioná un día.",
            );
            return;
        }

        if (!nuevoGrupo.hora_inicio || !nuevoGrupo.hora_fin) {
            await mostrarError(
                "Error",
                "Ingresá el horario completo.",
            );
            return;
        }

        if (nuevoGrupo.hora_inicio >= nuevoGrupo.hora_fin) {
            await mostrarError(
                "Error",
                "La hora de inicio debe ser anterior a la hora de finalización.",
            );
            return;
        }

        try {
            setCreandoGrupo(true);

            const datosGrupo = {
                id_disciplina: Number(nuevoGrupo.id_disciplina),
                nivel: nuevoGrupo.nivel.trim(),
                cupo_max: Number(nuevoGrupo.cupo_max),
                id_profesor: idProfesor,
                horarios: [
                    {
                        dia_semana: nuevoGrupo.dia_semana,
                        hora_inicio: nuevoGrupo.hora_inicio,
                        hora_fin: nuevoGrupo.hora_fin,
                    },
                ],
            };

            console.log("CREANDO GRUPO:", datosGrupo);

            await crearGrupo(datosGrupo);

            setMostrarFormularioGrupo(false);

            setNuevoGrupo({
                id_disciplina: Number(
                    disciplinas[0]?.id_disciplina ?? 1,
                ),
                nivel: "Principiante",
                cupo_max: 20,
                dia_semana: "lunes",
                hora_inicio: "18:00",
                hora_fin: "19:00",
            });

            await cargarGrupos();

            await mostrarExito(
                "Grupo creado",
                "El grupo fue creado correctamente.",
            );
        } catch (error: unknown) {
            console.error("ERROR CREANDO GRUPO:", error);

            await mostrarError(
                "No se pudo crear el grupo",
                obtenerMensajeError(
                    error,
                    "No se pudo crear el grupo.",
                ),
            );
        } finally {
            setCreandoGrupo(false);
        }
    };

    // ========================================================
    // ESTADÍSTICAS GENERALES
    // ========================================================

    const alumnosUnicos = useMemo(() => {
        const mapa = new Map<number, AlumnoClase>();

        Object.values(alumnosPorGrupo).forEach((lista) => {
            lista.forEach((alumno) => {
                const idAlumno = Number(alumno.id_alumno);

                if (esIdValido(idAlumno) && !mapa.has(idAlumno)) {
                    mapa.set(idAlumno, alumno);
                }
            });
        });

        return Array.from(mapa.values());
    }, [alumnosPorGrupo]);

    const totalAlumnos = alumnosUnicos.length;

    const totalPresentes = useMemo(
        () =>
            Object.values(asistencias).filter(
                (asistencia) => asistencia?.estado === "presente",
            ).length,
        [asistencias],
    );

    const totalAusentes = useMemo(
        () =>
            Object.values(asistencias).filter(
                (asistencia) => asistencia?.estado === "ausente",
            ).length,
        [asistencias],
    );

    const totalRegistradas = totalPresentes + totalAusentes;

    const porcentajeAsistencia =
        totalRegistradas > 0
            ? Math.round(
                  (totalPresentes / totalRegistradas) * 100,
              )
            : 0;

    // ========================================================
    // ESTADÍSTICAS DE LIQUIDACIONES
    // ========================================================

    const resumenLiquidaciones = useMemo(() => {
        const liquidacionesValidas = liquidaciones.filter(
            (liquidacion) => liquidacion.estado !== "Anulado",
        );

        const totalPendiente = liquidacionesValidas
            .filter(
                (liquidacion) => liquidacion.estado === "Pendiente",
            )
            .reduce(
                (total, liquidacion) =>
                    total + Number(liquidacion.monto_profesor || 0),
                0,
            );

        const totalPagado = liquidacionesValidas
            .filter(
                (liquidacion) => liquidacion.estado === "Pagado",
            )
            .reduce(
                (total, liquidacion) =>
                    total + Number(liquidacion.monto_profesor || 0),
                0,
            );

        return {
            cantidad: liquidacionesValidas.length,
            totalPendiente,
            totalPagado,
            totalGeneral: totalPendiente + totalPagado,
        };
    }, [liquidaciones]);

    // ========================================================
    // FORMATEO DE DATOS
    // ========================================================

    const formatearMoneda = (monto: number | string): string => {
        return Number(monto || 0).toLocaleString("es-AR", {
            style: "currency",
            currency: "ARS",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    };

    const formatearFecha = (fecha: string): string => {
        if (!fecha) return "-";

        const fechaNormalizada = new Date(fecha);

        if (Number.isNaN(fechaNormalizada.getTime())) {
            return fecha;
        }

        return fechaNormalizada.toLocaleDateString("es-AR");
    };

    // ========================================================
    // CLASE ACTUAL
    // ========================================================

    const claseActual = clases.find(
        (clase) =>
            Number(clase.id_clase) ===
            Number(claseSeleccionada),
    );

    // ========================================================
    // CAMBIAR SECCIÓN
    // ========================================================

    const cambiarSeccion = (nuevaSeccion: Seccion): void => {
        setSeccion(nuevaSeccion);

        if (
            nuevaSeccion !== "clases" &&
            nuevaSeccion !== "asistencias"
        ) {
            setClaseSeleccionada(null);
            setAlumnos([]);
            setAsistencias({});
            setErrorAlumnos("");
        }
    };

    // ========================================================
    // EFECTO INICIAL
    // ========================================================

    useEffect(() => {
        void cargarProfesor();
        void cargarDisciplinas();
    }, []);

    // ========================================================
    // CUANDO TENEMOS PROFESOR
    // ========================================================

    useEffect(() => {
        if (!idProfesor) return;

        void cargarGrupos();
        void cargarClases();
    }, [idProfesor]);

    // ========================================================
    // CUANDO CAMBIAN LOS GRUPOS
    // ========================================================

    useEffect(() => {
        if (grupos.length === 0) {
            setHorariosGrupo({});
            return;
        }

        void cargarHorariosGrupos();
    }, [grupos]);

    // ========================================================
    // CUANDO TENEMOS GRUPOS Y CLASES
    // ========================================================

    useEffect(() => {
        if (grupos.length === 0 || clases.length === 0) {
            setAlumnosPorGrupo({});
            return;
        }

        void cargarAlumnosGrupos();
    }, [grupos, clases]);

    // ========================================================
    // VALORES POR DEFECTO DEL FORMULARIO DE BOLETÍN
    // ========================================================

    useEffect(() => {
        setNuevoBoletin((anterior) => ({
            ...anterior,
            id_grupo:
                anterior.id_grupo ||
                (grupos[0]?.id_grupo ? Number(grupos[0].id_grupo) : 0),
            id_alumno:
                anterior.id_alumno ||
                (alumnosUnicos[0]?.id_alumno
                    ? Number(alumnosUnicos[0].id_alumno)
                    : 0),
        }));
    }, [grupos, alumnosUnicos]);

    // ========================================================
    // CARGAR BOLETINES AL ENTRAR EN LA SECCIÓN
    // ========================================================

    useEffect(() => {
        if (seccion === "boletines" && idProfesor) {
            void cargarBoletines();
        }
    }, [seccion, idProfesor]);

    // ========================================================
    // CARGAR LIQUIDACIONES AL ENTRAR EN LA SECCIÓN
    // ========================================================

    useEffect(() => {
        if (seccion === "liquidaciones" && idProfesor) {
            void cargarLiquidaciones();
        }
    }, [seccion, idProfesor]);

    // ========================================================
    // CARGAR DATOS DE COBRO AL ENTRAR EN MI PERFIL
    // ========================================================

    useEffect(() => {
        if (seccion === "perfil") {
            void cargarCuentaMP();
        }
    }, [seccion]);

    // ========================================================
    // LOADING INICIAL
    // ========================================================

    if (loadingProfesor) {
        return (
            <div className="profesor-dashboard">
                <div className="loading">
                    Cargando dashboard...
                </div>
            </div>
        );
    }

    // ========================================================
    // RENDER
    // ========================================================

    return (
        <div className="profesor-dashboard">
            <aside className="sidebar">
                <div className="sidebar-header">
                    <h2>Academia</h2>
                    <span>Panel de profesor</span>
                </div>

                <nav className="sidebar-nav">
                    <button
                        className={seccion === "inicio" ? "active" : ""}
                        onClick={() => cambiarSeccion("inicio")}
                    >
                        🏠 Inicio
                    </button>

                    <button
                        className={seccion === "grupos" ? "active" : ""}
                        onClick={() => cambiarSeccion("grupos")}
                    >
                        👥 Mis grupos
                    </button>

                    <button
                        className={seccion === "clases" ? "active" : ""}
                        onClick={() => cambiarSeccion("clases")}
                    >
                        📚 Mis clases
                    </button>

                    <button
                        className={seccion === "alumnos" ? "active" : ""}
                        onClick={() => cambiarSeccion("alumnos")}
                    >
                        🎓 Mis alumnos
                    </button>

                    <button
                        className={seccion === "asistencias" ? "active" : ""}
                        onClick={() => cambiarSeccion("asistencias")}
                    >
                        ✅ Asistencias
                    </button>

                    <button
                        className={seccion === "boletines" ? "active" : ""}
                        onClick={() => cambiarSeccion("boletines")}
                    >
                        📋 Boletines
                    </button>

                    <button
                        className={
                            seccion === "liquidaciones" ? "active" : ""
                        }
                        onClick={() => cambiarSeccion("liquidaciones")}
                    >
                        💰 Liquidaciones
                    </button>

                    <button
                        className={seccion === "perfil" ? "active" : ""}
                        onClick={() => cambiarSeccion("perfil")}
                    >
                        👤 Mi perfil
                    </button>
                </nav>

                <div className="sidebar-footer">
                    <button
                        className="logout-button"
                        onClick={cerrarSesion}
                    >
                        🚪 Cerrar sesión
                    </button>
                </div>
            </aside>

            <main className="main-content">
                <header className="dashboard-header">
                    <div>
                        <span className="section-label">
                            PANEL DE PROFESOR
                        </span>

                        <h1>
                            {profesor?.nombre
                                ? `Hola, ${profesor.nombre}`
                                : "Panel del profesor"}
                        </h1>
                    </div>

                    <div className="header-user">
                        <div className="user-avatar">
                            {profesor?.nombre
                                ?.charAt(0)
                                ?.toUpperCase() ?? "P"}
                        </div>

                        <div>
                            <strong>
                                {profesor?.nombre} {profesor?.apellido}
                            </strong>
                            <span>Profesor</span>
                        </div>
                    </div>
                </header>

                {/* ================================================== */}
                {/* INICIO */}
                {/* ================================================== */}

                {seccion === "inicio" && (
                    <section className="dashboard-section">
                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        INICIO
                                    </span>

                                    <h2>Bienvenido al panel</h2>

                                    <p>
                                        Desde acá podés administrar tus grupos,
                                        clases, alumnos y asistencias.
                                    </p>
                                </div>
                            </div>

                            <div className="stats-grid">
                                <div className="stat-card">
                                    <span>Grupos</span>
                                    <strong>{grupos.length}</strong>
                                </div>

                                <div className="stat-card">
                                    <span>Clases</span>
                                    <strong>{clases.length}</strong>
                                </div>

                                <div className="stat-card">
                                    <span>Alumnos</span>
                                    <strong>
                                        {loadingAlumnosGrupos
                                            ? "..."
                                            : totalAlumnos}
                                    </strong>
                                </div>

                                <div className="stat-card">
                                    <span>Profesor</span>
                                    <strong>#{idProfesor ?? "-"}</strong>
                                </div>
                            </div>

                            <div
                                className="dashboard-card"
                                style={{ marginTop: "25px" }}
                            >
                                <div className="card-header">
                                    <div>
                                        <span className="section-label">
                                            RESUMEN
                                        </span>
                                        <h2>Actividad</h2>
                                    </div>
                                </div>

                                <div className="stats-grid">
                                    <div className="stat-card">
                                        <span>Presentes</span>
                                        <strong>{totalPresentes}</strong>
                                    </div>

                                    <div className="stat-card">
                                        <span>Ausentes</span>
                                        <strong>{totalAusentes}</strong>
                                    </div>

                                    <div className="stat-card">
                                        <span>Registradas</span>
                                        <strong>{totalRegistradas}</strong>
                                    </div>

                                    <div className="stat-card">
                                        <span>Asistencia</span>
                                        <strong>{porcentajeAsistencia}%</strong>
                                    </div>
                                </div>
                            </div>

                            <div
                                className="dashboard-card"
                                style={{ marginTop: "25px" }}
                            >
                                <div className="card-header">
                                    <div>
                                        <span className="section-label">
                                            ACCIONES
                                        </span>
                                        <h2>Accesos rápidos</h2>
                                    </div>
                                </div>

                                <div
                                    style={{
                                        display: "flex",
                                        flexWrap: "wrap",
                                        gap: "12px",
                                    }}
                                >
                                    <button
                                        className="primary-button"
                                        onClick={() =>
                                            cambiarSeccion("grupos")
                                        }
                                    >
                                        👥 Ver grupos
                                    </button>

                                    <button
                                        className="primary-button"
                                        onClick={() =>
                                            cambiarSeccion("clases")
                                        }
                                    >
                                        📚 Ver clases
                                    </button>

                                    <button
                                        className="primary-button"
                                        onClick={() =>
                                            cambiarSeccion("alumnos")
                                        }
                                    >
                                        🎓 Ver alumnos
                                    </button>

                                    <button
                                        className="primary-button"
                                        onClick={() =>
                                            cambiarSeccion("asistencias")
                                        }
                                    >
                                        ✅ Asistencias
                                    </button>

                                    <button
                                        className="primary-button"
                                        onClick={() =>
                                            cambiarSeccion("boletines")
                                        }
                                    >
                                        📋 Boletines
                                    </button>

                                    <button
                                        className="primary-button"
                                        onClick={() =>
                                            cambiarSeccion("liquidaciones")
                                        }
                                    >
                                        💰 Mis liquidaciones
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {/* ================================================== */}
                {/* GRUPOS */}
                {/* ================================================== */}

                {seccion === "grupos" && (
                    <section className="dashboard-section">
                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        GRUPOS
                                    </span>

                                    <h2>Mis grupos</h2>

                                    <p>
                                        Grupos que tenés asignados.
                                    </p>
                                </div>

                                <button
                                    className="primary-button"
                                    onClick={() =>
                                        setMostrarFormularioGrupo(
                                            !mostrarFormularioGrupo,
                                        )
                                    }
                                >
                                    {mostrarFormularioGrupo
                                        ? "Cancelar"
                                        : "+ Crear grupo"}
                                </button>
                            </div>

                            {mostrarFormularioGrupo && (
                                <div
                                    className="dashboard-card"
                                    style={{ marginTop: "20px" }}
                                >
                                    <div className="card-header">
                                        <div>
                                            <span className="section-label">
                                                NUEVO GRUPO
                                            </span>

                                            <h2>Crear grupo</h2>

                                            <p>
                                                Completá los datos del nuevo
                                                grupo.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="profile-info">
                                        <div className="profile-row">
                                            <span>Disciplina</span>

                                            <select
                                                value={
                                                    nuevoGrupo.id_disciplina
                                                }
                                                onChange={(e) =>
                                                    cambiarDatoGrupo(
                                                        "id_disciplina",
                                                        Number(e.target.value),
                                                    )
                                                }
                                                disabled={loadingDisciplinas}
                                            >
                                                {loadingDisciplinas ? (
                                                    <option value="">
                                                        Cargando...
                                                    </option>
                                                ) : disciplinas.length === 0 ? (
                                                    <option value="">
                                                        No hay disciplinas
                                                    </option>
                                                ) : (
                                                    disciplinas.map(
                                                        (disciplina) => (
                                                            <option
                                                                key={
                                                                    disciplina.id_disciplina
                                                                }
                                                                value={
                                                                    disciplina.id_disciplina
                                                                }
                                                            >
                                                                {
                                                                    disciplina.disciplina
                                                                }
                                                            </option>
                                                        ),
                                                    )
                                                )}
                                            </select>
                                        </div>

                                        <div className="profile-row">
                                            <span>Nivel</span>

                                            <select
                                                value={nuevoGrupo.nivel}
                                                onChange={(e) =>
                                                    cambiarDatoGrupo(
                                                        "nivel",
                                                        e.target.value,
                                                    )
                                                }
                                            >
                                                <option value="Principiante">
                                                    Principiante
                                                </option>
                                                <option value="Intermedio">
                                                    Intermedio
                                                </option>
                                                <option value="Avanzado">
                                                    Avanzado
                                                </option>
                                            </select>
                                        </div>

                                        <div className="profile-row">
                                            <span>Cupo máximo</span>

                                            <input
                                                type="number"
                                                min="1"
                                                step="1"
                                                value={nuevoGrupo.cupo_max}
                                                onChange={(e) =>
                                                    cambiarDatoGrupo(
                                                        "cupo_max",
                                                        Number(e.target.value),
                                                    )
                                                }
                                            />
                                        </div>

                                        <div className="profile-row">
                                            <span>Día</span>

                                            <select
                                                value={nuevoGrupo.dia_semana}
                                                onChange={(e) =>
                                                    cambiarDatoGrupo(
                                                        "dia_semana",
                                                        e.target.value,
                                                    )
                                                }
                                            >
                                                <option value="lunes">
                                                    Lunes
                                                </option>
                                                <option value="martes">
                                                    Martes
                                                </option>
                                                <option value="miércoles">
                                                    Miércoles
                                                </option>
                                                <option value="jueves">
                                                    Jueves
                                                </option>
                                                <option value="viernes">
                                                    Viernes
                                                </option>
                                                <option value="sábado">
                                                    Sábado
                                                </option>
                                                <option value="domingo">
                                                    Domingo
                                                </option>
                                            </select>
                                        </div>

                                        <div className="profile-row">
                                            <span>Hora inicio</span>

                                            <input
                                                type="time"
                                                value={nuevoGrupo.hora_inicio}
                                                onChange={(e) =>
                                                    cambiarDatoGrupo(
                                                        "hora_inicio",
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                        </div>

                                        <div className="profile-row">
                                            <span>Hora fin</span>

                                            <input
                                                type="time"
                                                value={nuevoGrupo.hora_fin}
                                                onChange={(e) =>
                                                    cambiarDatoGrupo(
                                                        "hora_fin",
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                        </div>

                                        <div
                                            style={{
                                                marginTop: "20px",
                                                display: "flex",
                                                gap: "10px",
                                            }}
                                        >
                                            <button
                                                className="primary-button"
                                                onClick={ejecutarCrearGrupo}
                                                disabled={
                                                    creandoGrupo ||
                                                    loadingDisciplinas ||
                                                    disciplinas.length === 0
                                                }
                                            >
                                                {creandoGrupo
                                                    ? "Creando..."
                                                    : "Crear grupo"}
                                            </button>

                                            <button
                                                className="outline-button"
                                                onClick={() =>
                                                    setMostrarFormularioGrupo(
                                                        false,
                                                    )
                                                }
                                                disabled={creandoGrupo}
                                            >
                                                Cancelar
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {loadingGrupos ? (
                                <div className="loading">
                                    Cargando grupos...
                                </div>
                            ) : errorGrupos ? (
                                <div
                                    className="dashboard-warning"
                                    style={{ whiteSpace: "pre-line" }}
                                >
                                    ⚠️ {errorGrupos}
                                </div>
                            ) : grupos.length === 0 ? (
                                <div className="empty-state">
                                    <div>👥</div>
                                    <strong>No tenés grupos</strong>
                                    <span>
                                        Todavía no hay grupos asignados.
                                    </span>
                                </div>
                            ) : (
                                <div className="groups-grid">
                                    {grupos.map((grupo) => {
                                        const alumnosGrupo =
                                            alumnosPorGrupo[
                                                grupo.id_grupo
                                            ] ?? [];

                                        const horarios =
                                            horariosGrupo[grupo.id_grupo] ??
                                            grupo.horarios ??
                                            [];

                                        return (
                                            <div
                                                className="group-card"
                                                key={grupo.id_grupo}
                                            >
                                                <div className="group-card-header">
                                                    <span>
                                                        {grupo.disciplina}
                                                    </span>
                                                    <span>{grupo.nivel}</span>
                                                </div>

                                                <h3>{grupo.disciplina}</h3>

                                                <p>
                                                    Nivel: {grupo.nivel}
                                                </p>

                                                <p>
                                                    👥 Alumnos:{" "}
                                                    {loadingAlumnosGrupos
                                                        ? "..."
                                                        : alumnosGrupo.length}{" "}
                                                    / {grupo.cupo_max}
                                                </p>

                                                {loadingHorarios ? (
                                                    <div className="loading">
                                                        Cargando horarios...
                                                    </div>
                                                ) : horarios.length > 0 ? (
                                                    <div className="group-schedule">
                                                        {horarios.map(
                                                            (
                                                                horario: any,
                                                                indice: number,
                                                            ) => (
                                                                <div
                                                                    key={
                                                                        horario.id_horario ??
                                                                        indice
                                                                    }
                                                                >
                                                                    📅{" "}
                                                                    {
                                                                        horario.dia_semana
                                                                    }
                                                                    <br />
                                                                    🕐{" "}
                                                                    {
                                                                        horario.hora_inicio
                                                                    }{" "}
                                                                    -{" "}
                                                                    {
                                                                        horario.hora_fin
                                                                    }
                                                                </div>
                                                            ),
                                                        )}
                                                    </div>
                                                ) : null}

                                                <button
                                                    className="primary-button"
                                                    style={{
                                                        marginTop: "15px",
                                                    }}
                                                    onClick={() =>
                                                        cambiarSeccion("clases")
                                                    }
                                                >
                                                    📚 Ver clases
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {/* ================================================== */}
                {/* CLASES */}
                {/* ================================================== */}

                {seccion === "clases" && (
                    <section className="dashboard-section">
                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        CLASES
                                    </span>

                                    <h2>Mis clases</h2>

                                    <p>
                                        Seleccioná una clase para consultar
                                        sus alumnos y registrar asistencia.
                                    </p>
                                </div>
                            </div>

                            {loadingClases ? (
                                <div className="loading">
                                    Cargando clases...
                                </div>
                            ) : errorClases ? (
                                <div
                                    className="dashboard-warning"
                                    style={{ whiteSpace: "pre-line" }}
                                >
                                    ⚠️ {errorClases}
                                </div>
                            ) : clases.length === 0 ? (
                                <div className="empty-state">
                                    <div>📚</div>
                                    <strong>No tenés clases</strong>
                                    <span>
                                        No hay clases asignadas actualmente.
                                    </span>
                                </div>
                            ) : (
                                <div className="classes-grid">
                                    {clases.map((clase) => (
                                        <div
                                            className={
                                                Number(claseSeleccionada) ===
                                                Number(clase.id_clase)
                                                    ? "class-card selected"
                                                    : "class-card"
                                            }
                                            key={clase.id_clase}
                                            onClick={() =>
                                                void cargarAlumnosClase(
                                                    Number(clase.id_clase),
                                                )
                                            }
                                        >
                                            <div className="class-card-header">
                                                <span>Clase</span>
                                                <span>
                                                    #{clase.id_clase}
                                                </span>
                                            </div>

                                            <h3>
                                                {clase.disciplina ?? "Clase"}
                                            </h3>

                                            {clase.nivel && (
                                                <p>
                                                    Nivel: {clase.nivel}
                                                </p>
                                            )}

                                            <p>Grupo: {clase.id_grupo}</p>

                                            {clase.fecha && (
                                                <p>📅 {clase.fecha}</p>
                                            )}

                                            {clase.hora_inicio && (
                                                <p>
                                                    🕐 {clase.hora_inicio} -{" "}
                                                    {clase.hora_fin}
                                                </p>
                                            )}

                                            {clase.estado && (
                                                <p>
                                                    Estado: {clase.estado}
                                                </p>
                                            )}

                                            <button
                                                className="primary-button"
                                                onClick={(event) => {
                                                    event.stopPropagation();

                                                    void cargarAlumnosClase(
                                                        Number(clase.id_clase),
                                                    );
                                                }}
                                            >
                                                Ver alumnos
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {claseSeleccionada !== null && (
                            <div className="dashboard-card class-students">
                                <div className="card-header">
                                    <div>
                                        <span className="section-label">
                                            ASISTENCIA
                                        </span>

                                        <h2>Alumnos de la clase</h2>

                                        {claseActual && (
                                            <p>
                                                {claseActual.disciplina ??
                                                    "Clase"}{" "}
                                                · {claseActual.fecha}
                                            </p>
                                        )}
                                    </div>

                                    <button
                                        className="outline-button"
                                        onClick={() => {
                                            setClaseSeleccionada(null);
                                            setAlumnos([]);
                                            setAsistencias({});
                                            setErrorAlumnos("");
                                        }}
                                    >
                                        Cerrar
                                    </button>
                                </div>

                                {loadingAlumnos || loadingAsistencias ? (
                                    <div className="loading">
                                        Cargando alumnos y asistencias...
                                    </div>
                                ) : errorAlumnos && alumnos.length === 0 ? (
                                    <div
                                        className="dashboard-warning"
                                        style={{ whiteSpace: "pre-line" }}
                                    >
                                        ⚠️ {errorAlumnos}
                                    </div>
                                ) : alumnos.length === 0 ? (
                                    <div className="empty-state">
                                        <div>🎓</div>
                                        <strong>
                                            No hay alumnos registrados
                                        </strong>
                                        <span>
                                            Esta clase todavía no tiene alumnos.
                                        </span>
                                    </div>
                                ) : (
                                    <>
                                        {errorAlumnos && (
                                            <div
                                                className="dashboard-warning"
                                                style={{
                                                    whiteSpace: "pre-line",
                                                    marginBottom: "15px",
                                                }}
                                            >
                                                ⚠️ {errorAlumnos}
                                            </div>
                                        )}

                                        <div className="attendance-list">
                                            {alumnos.map((alumno) => {
                                                const idAlumno = Number(
                                                    alumno.id_alumno,
                                                );

                                                const asistencia =
                                                    asistencias[idAlumno];

                                                const estado =
                                                    asistencia?.estado;

                                                const guardando =
                                                    guardandoAsistencia ===
                                                    idAlumno;

                                                return (
                                                    <div
                                                        className="attendance-item"
                                                        key={idAlumno}
                                                    >
                                                        <div className="student-avatar">
                                                            {alumno.nombre
                                                                ?.charAt(0)
                                                                ?.toUpperCase()}
                                                        </div>

                                                        <div className="attendance-student">
                                                            <strong>
                                                                {alumno.nombre}{" "}
                                                                {alumno.apellido}
                                                            </strong>

                                                            <span>
                                                                ID Alumno:{" "}
                                                                {idAlumno}
                                                            </span>

                                                            {alumno.dni && (
                                                                <span>
                                                                    DNI:{" "}
                                                                    {alumno.dni}
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="attendance-status">
                                                            {asistencia ? (
                                                                <span
                                                                    className={
                                                                        estado ===
                                                                        "presente"
                                                                            ? "status present"
                                                                            : "status absent"
                                                                    }
                                                                >
                                                                    {estado ===
                                                                    "presente"
                                                                        ? "✓ Presente"
                                                                        : "✕ Ausente"}
                                                                </span>
                                                            ) : (
                                                                <span className="status pending">
                                                                    Sin registrar
                                                                </span>
                                                            )}
                                                        </div>

                                                        {!asistencia && (
                                                            <div className="attendance-actions">
                                                                <button
                                                                    className="attendance-present"
                                                                    disabled={
                                                                        guardandoAsistencia !==
                                                                        null
                                                                    }
                                                                    onClick={() =>
                                                                        void guardarAsistencia(
                                                                            idAlumno,
                                                                            Number(
                                                                                claseSeleccionada,
                                                                            ),
                                                                            "presente",
                                                                        )
                                                                    }
                                                                >
                                                                    {guardando
                                                                        ? "Guardando..."
                                                                        : "✓ Presente"}
                                                                </button>

                                                                <button
                                                                    className="attendance-absent"
                                                                    disabled={
                                                                        guardandoAsistencia !==
                                                                        null
                                                                    }
                                                                    onClick={() =>
                                                                        void guardarAsistencia(
                                                                            idAlumno,
                                                                            Number(
                                                                                claseSeleccionada,
                                                                            ),
                                                                            "ausente",
                                                                        )
                                                                    }
                                                                >
                                                                    {guardando
                                                                        ? "Guardando..."
                                                                        : "✕ Ausente"}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </section>
                )}

                {/* ================================================== */}
                {/* ALUMNOS */}
                {/* ================================================== */}

                {seccion === "alumnos" && (
                    <section className="dashboard-section">
                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        ALUMNOS
                                    </span>

                                    <h2>Mis alumnos</h2>

                                    <p>
                                        Alumnos asociados a tus grupos y clases.
                                    </p>
                                </div>
                            </div>

                            {loadingAlumnosGrupos ? (
                                <div className="loading">
                                    Cargando alumnos...
                                </div>
                            ) : totalAlumnos === 0 ? (
                                <div className="empty-state">
                                    <div>🎓</div>
                                    <strong>No hay alumnos</strong>
                                    <span>
                                        Todavía no hay alumnos asociados a tus
                                        clases.
                                    </span>
                                </div>
                            ) : (
                                <div className="attendance-list">
                                    {alumnosUnicos.map((alumno) => (
                                        <div
                                            className="attendance-item"
                                            key={alumno.id_alumno}
                                        >
                                            <div className="student-avatar">
                                                {alumno.nombre
                                                    ?.charAt(0)
                                                    ?.toUpperCase()}
                                            </div>

                                            <div className="attendance-student">
                                                <strong>
                                                    {alumno.nombre}{" "}
                                                    {alumno.apellido}
                                                </strong>

                                                <span>
                                                    ID Alumno:{" "}
                                                    {alumno.id_alumno}
                                                </span>

                                                {alumno.dni && (
                                                    <span>
                                                        DNI: {alumno.dni}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="attendance-actions">
                                                <button
                                                    className="outline-button"
                                                    onClick={() => {
                                                        setNuevoBoletin((anterior) => ({
                                                            ...anterior,
                                                            id_alumno: Number(alumno.id_alumno),
                                                        }));
                                                        cambiarSeccion("boletines");
                                                    }}
                                                >
                                                    📋 Crear boletín
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {/* ================================================== */}
                {/* ASISTENCIAS */}
                {/* ================================================== */}

                {seccion === "asistencias" && (
                    <section className="dashboard-section">
                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        ASISTENCIAS
                                    </span>

                                    <h2>Registro de asistencias</h2>

                                    <p>
                                        Seleccioná una clase para consultar y
                                        registrar la asistencia.
                                    </p>
                                </div>
                            </div>

                            <div className="stats-grid">
                                <div className="stat-card">
                                    <span>Presentes</span>
                                    <strong>{totalPresentes}</strong>
                                </div>

                                <div className="stat-card">
                                    <span>Ausentes</span>
                                    <strong>{totalAusentes}</strong>
                                </div>

                                <div className="stat-card">
                                    <span>Registradas</span>
                                    <strong>{totalRegistradas}</strong>
                                </div>

                                <div className="stat-card">
                                    <span>Porcentaje</span>
                                    <strong>{porcentajeAsistencia}%</strong>
                                </div>
                            </div>

                            {loadingClases ? (
                                <div className="loading">
                                    Cargando clases...
                                </div>
                            ) : errorClases ? (
                                <div
                                    className="dashboard-warning"
                                    style={{ whiteSpace: "pre-line" }}
                                >
                                    ⚠️ {errorClases}
                                </div>
                            ) : clases.length === 0 ? (
                                <div className="empty-state">
                                    <div>📚</div>
                                    <strong>No tenés clases</strong>
                                    <span>
                                        No hay clases asignadas actualmente.
                                    </span>
                                </div>
                            ) : (
                                <div className="classes-grid">
                                    {clases.map((clase) => (
                                        <div
                                            className="class-card"
                                            key={clase.id_clase}
                                        >
                                            <h3>
                                                {clase.disciplina ?? "Clase"}
                                            </h3>

                                            <p>📅 {clase.fecha}</p>

                                            <p>
                                                🕐 {clase.hora_inicio} -{" "}
                                                {clase.hora_fin}
                                            </p>

                                            <button
                                                className="primary-button"
                                                onClick={() => {
                                                    setSeccion("clases");

                                                    void cargarAlumnosClase(
                                                        Number(clase.id_clase),
                                                    );
                                                }}
                                            >
                                                Registrar asistencia
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {/* ================================================== */}
                {/* BOLETINES POR ALUMNO */}
                {/* ================================================== */}

                {seccion === "boletines" && (
                    <section className="dashboard-section">
                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        BOLETINES
                                    </span>

                                    <h2>Boletines por alumno</h2>

                                    <p>
                                        Creá y consultá boletines individuales
                                        para cada alumno.
                                    </p>
                                </div>

                                <button
                                    className="outline-button"
                                    onClick={() => void cargarBoletines()}
                                    disabled={loadingBoletines}
                                >
                                    {loadingBoletines
                                        ? "Actualizando..."
                                        : "↻ Actualizar"}
                                </button>
                            </div>

                            {errorBoletines && (
                                <div
                                    className="dashboard-warning"
                                    style={{
                                        whiteSpace: "pre-line",
                                        marginBottom: "20px",
                                    }}
                                >
                                    ⚠️ {errorBoletines}
                                </div>
                            )}

                            <div className="profile-info">
                                <div className="profile-row">
                                    <span>Alumno</span>

                                    {alumnosUnicos.length > 0 ? (
                                        <select
                                            value={nuevoBoletin.id_alumno}
                                            onChange={(e) =>
                                                cambiarDatoBoletin(
                                                    "id_alumno",
                                                    Number(e.target.value),
                                                )
                                            }
                                            disabled={creandoBoletin}
                                        >
                                            <option value={0}>
                                                Seleccioná un alumno...
                                            </option>
                                            {alumnosUnicos.map((alumno) => (
                                                <option
                                                    key={alumno.id_alumno}
                                                    value={alumno.id_alumno}
                                                >
                                                    {alumno.nombre} {alumno.apellido} (#{alumno.id_alumno})
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            type="number"
                                            min="1"
                                            step="1"
                                            placeholder="ID del alumno"
                                            value={nuevoBoletin.id_alumno || ""}
                                            onChange={(e) =>
                                                cambiarDatoBoletin(
                                                    "id_alumno",
                                                    Number(e.target.value),
                                                )
                                            }
                                            disabled={creandoBoletin}
                                        />
                                    )}
                                </div>

                                <div className="profile-row">
                                    <span>Grupo</span>

                                    {grupos.length > 0 ? (
                                        <select
                                            value={nuevoBoletin.id_grupo}
                                            onChange={(e) =>
                                                cambiarDatoBoletin(
                                                    "id_grupo",
                                                    Number(e.target.value),
                                                )
                                            }
                                            disabled={creandoBoletin}
                                        >
                                            <option value={0}>
                                                Seleccioná un grupo...
                                            </option>
                                            {grupos.map((grupo) => (
                                                <option
                                                    key={grupo.id_grupo}
                                                    value={grupo.id_grupo}
                                                >
                                                    {grupo.disciplina} · {grupo.nivel} (#{grupo.id_grupo})
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            type="number"
                                            min="1"
                                            step="1"
                                            placeholder="ID del grupo"
                                            value={nuevoBoletin.id_grupo || ""}
                                            onChange={(e) =>
                                                cambiarDatoBoletin(
                                                    "id_grupo",
                                                    Number(e.target.value),
                                                )
                                            }
                                            disabled={creandoBoletin}
                                        />
                                    )}
                                </div>

                                <div className="profile-row">
                                    <span>ID Período</span>

                                    <input
                                        type="number"
                                        min="1"
                                        step="1"
                                        value={nuevoBoletin.id_periodo}
                                        onChange={(e) =>
                                            cambiarDatoBoletin(
                                                "id_periodo",
                                                Number(e.target.value),
                                            )
                                        }
                                        disabled={creandoBoletin}
                                    />
                                </div>

                                <div className="profile-row">
                                    <span>Año</span>

                                    <input
                                        type="number"
                                        min="2000"
                                        max="2100"
                                        step="1"
                                        value={nuevoBoletin.anio}
                                        onChange={(e) =>
                                            cambiarDatoBoletin(
                                                "anio",
                                                Number(e.target.value),
                                            )
                                        }
                                        disabled={creandoBoletin}
                                    />
                                </div>

                                <div className="profile-row">
                                    <span>Fecha de evaluación</span>

                                    <input
                                        type="date"
                                        value={nuevoBoletin.fecha_evaluacion}
                                        onChange={(e) =>
                                            cambiarDatoBoletin(
                                                "fecha_evaluacion",
                                                e.target.value,
                                            )
                                        }
                                        disabled={creandoBoletin}
                                    />
                                </div>

                                <div className="profile-row">
                                    <span>Observaciones</span>

                                    <input
                                        type="text"
                                        placeholder="Observaciones del desempeño del alumno..."
                                        value={nuevoBoletin.observaciones}
                                        onChange={(e) =>
                                            cambiarDatoBoletin(
                                                "observaciones",
                                                e.target.value,
                                            )
                                        }
                                        disabled={creandoBoletin}
                                    />
                                </div>

                                <div
                                    style={{
                                        marginTop: "20px",
                                        display: "flex",
                                        gap: "10px",
                                    }}
                                >
                                    <button
                                        className="primary-button"
                                        onClick={() =>
                                            void ejecutarCrearBoletin()
                                        }
                                        disabled={creandoBoletin}
                                    >
                                        {creandoBoletin
                                            ? "Guardando boletín..."
                                            : "Crear boletín"}
                                    </button>
                                </div>
                            </div>

                            {loadingBoletines ? (
                                <div className="loading">
                                    Cargando boletines...
                                </div>
                            ) : boletines.length === 0 ? (
                                <div
                                    className="empty-state"
                                    style={{ marginTop: "25px" }}
                                >
                                    <div>📋</div>
                                    <strong>No hay boletines registrados</strong>
                                    <span>
                                        Completá el formulario para crear el
                                        primer boletín de un alumno.
                                    </span>
                                </div>
                            ) : (
                                <div
                                    className="groups-grid"
                                    style={{ marginTop: "25px" }}
                                >
                                    {boletines.map((boletin) => (
                                        <article
                                            className="group-card"
                                            key={boletin.id_boletin}
                                        >
                                            <div className="group-card-header">
                                                <span>
                                                    Boletín #{boletin.id_boletin}
                                                </span>
                                                <span>{boletin.anio}</span>
                                            </div>

                                            <h3>
                                                {boletin.nombre_alumno ||
                                                boletin.apellido_alumno
                                                    ? `${boletin.nombre_alumno ?? ""} ${boletin.apellido_alumno ?? ""}`.trim()
                                                    : `Alumno #${boletin.id_alumno}`}
                                            </h3>

                                            <div className="profile-info">
                                                <div className="profile-row">
                                                    <span>Alumno</span>
                                                    <strong>
                                                        #{boletin.id_alumno}
                                                    </strong>
                                                </div>

                                                <div className="profile-row">
                                                    <span>Grupo</span>
                                                    <strong>
                                                        {boletin.disciplina
                                                            ? `${boletin.disciplina}${boletin.nivel ? ` · ${boletin.nivel}` : ""}`
                                                            : `#${boletin.id_grupo}`}
                                                    </strong>
                                                </div>

                                                <div className="profile-row">
                                                    <span>Período</span>
                                                    <strong>
                                                        {boletin.periodo ??
                                                            `#${boletin.id_periodo}`}
                                                    </strong>
                                                </div>

                                                <div className="profile-row">
                                                    <span>Evaluación</span>
                                                    <strong>
                                                        {formatearFecha(
                                                            boletin.fecha_evaluacion,
                                                        )}
                                                    </strong>
                                                </div>

                                                <div className="profile-row">
                                                    <span>Observaciones</span>
                                                    <strong>
                                                        {boletin.observaciones ||
                                                            "-"}
                                                    </strong>
                                                </div>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {/* ================================================== */}
                {/* LIQUIDACIONES */}
                {/* ================================================== */}

                {seccion === "liquidaciones" && (
                    <section className="dashboard-section">
                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        LIQUIDACIONES
                                    </span>

                                    <h2>Mis liquidaciones</h2>

                                    <p>
                                        Consultá tus ingresos, pagos pendientes
                                        y liquidaciones anteriores.
                                    </p>
                                </div>

                                <button
                                    className="outline-button"
                                    onClick={() =>
                                        void cargarLiquidaciones()
                                    }
                                    disabled={loadingLiquidaciones}
                                >
                                    {loadingLiquidaciones
                                        ? "Actualizando..."
                                        : "↻ Actualizar"}
                                </button>
                            </div>

                            {/* ERROR */}
                            {errorLiquidaciones && (
                                <div
                                    className="dashboard-warning"
                                    style={{
                                        whiteSpace: "pre-line",
                                        marginBottom: "20px",
                                    }}
                                >
                                    ⚠️ {errorLiquidaciones}
                                </div>
                            )}

                            {/* RESUMEN ECONÓMICO */}
                            <div className="stats-grid">
                                <div className="stat-card">
                                    <span>Total generado</span>
                                    <strong>
                                        {formatearMoneda(
                                            resumenLiquidaciones.totalGeneral,
                                        )}
                                    </strong>
                                </div>

                                <div className="stat-card">
                                    <span>Pendiente de pago</span>
                                    <strong>
                                        {formatearMoneda(
                                            resumenLiquidaciones.totalPendiente,
                                        )}
                                    </strong>
                                </div>

                                <div className="stat-card">
                                    <span>Total cobrado</span>
                                    <strong>
                                        {formatearMoneda(
                                            resumenLiquidaciones.totalPagado,
                                        )}
                                    </strong>
                                </div>

                                <div className="stat-card">
                                    <span>Liquidaciones</span>
                                    <strong>
                                        {resumenLiquidaciones.cantidad}
                                    </strong>
                                </div>
                            </div>

                            {/* CARGANDO */}
                            {loadingLiquidaciones ? (
                                <div className="loading">
                                    Cargando tus liquidaciones...
                                </div>
                            ) : errorLiquidaciones &&
                              liquidaciones.length === 0 ? (
                                <div className="empty-state">
                                    <div>⚠️</div>

                                    <strong>
                                        No se pudieron cargar las liquidaciones
                                    </strong>

                                    <span>
                                        Intentá actualizar la información.
                                    </span>
                                </div>
                            ) : liquidaciones.length === 0 ? (
                                <div className="empty-state">
                                    <div>💰</div>

                                    <strong>
                                        Todavía no tenés liquidaciones
                                    </strong>

                                    <span>
                                        Cuando se generen liquidaciones
                                        correspondientes a tus alumnos,
                                        vas a poder consultarlas acá.
                                    </span>
                                </div>
                            ) : (
                                <>
                                    <div
                                        className="card-header"
                                        style={{ marginTop: "30px" }}
                                    >
                                        <div>
                                            <span className="section-label">
                                                HISTORIAL
                                            </span>

                                            <h2>
                                                Detalle de liquidaciones
                                            </h2>

                                            <p>
                                                Cada registro corresponde a tu
                                                participación en una cuota.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="groups-grid">
                                        {liquidaciones.map((liquidacion) => {
                                            const estado =
                                                liquidacion.estado;

                                            const porcentaje = Number(
                                                liquidacion.porcentaje ?? 30,
                                            );

                                            return (
                                                <article
                                                    className="group-card"
                                                    key={
                                                        liquidacion.id_liquidacion
                                                    }
                                                >
                                                    <div className="group-card-header">
                                                        <span>
                                                            Liquidación #
                                                            {
                                                                liquidacion.id_liquidacion
                                                            }
                                                        </span>

                                                        <span
                                                            className={
                                                                estado ===
                                                                "Pagado"
                                                                    ? "status present"
                                                                    : estado ===
                                                                        "Anulado"
                                                                      ? "status absent"
                                                                      : "status pending"
                                                            }
                                                        >
                                                            {estado}
                                                        </span>
                                                    </div>

                                                    <h3>
                                                        {liquidacion.mes_anio
                                                            ? `Período ${liquidacion.mes_anio}`
                                                            : `Cuota #${liquidacion.id_cuota}`}
                                                    </h3>

                                                    <div className="profile-info">
                                                        <div className="profile-row">
                                                            <span>
                                                                Cuota asociada
                                                            </span>

                                                            <strong>
                                                                #
                                                                {
                                                                    liquidacion.id_cuota
                                                                }
                                                            </strong>
                                                        </div>

                                                        <div className="profile-row">
                                                            <span>
                                                                Fecha de
                                                                generación
                                                            </span>

                                                            <strong>
                                                                {formatearFecha(
                                                                    liquidacion.fecha_generacion,
                                                                )}
                                                            </strong>
                                                        </div>

                                                        <div className="profile-row">
                                                            <span>
                                                                Porcentaje del
                                                                profesor
                                                            </span>

                                                            <strong>
                                                                {porcentaje}%
                                                            </strong>
                                                        </div>

                                                        <div className="profile-row">
                                                            <span>
                                                                Base asignada
                                                            </span>

                                                            <strong>
                                                                {formatearMoneda(
                                                                    liquidacion.monto_base,
                                                                )}
                                                            </strong>
                                                        </div>

                                                        <div className="profile-row">
                                                            <span>
                                                                Tu remuneración
                                                            </span>

                                                            <strong>
                                                                {formatearMoneda(
                                                                    liquidacion.monto_profesor,
                                                                )}
                                                            </strong>
                                                        </div>

                                                        <div className="profile-row">
                                                            <span>
                                                                Parte de la
                                                                academia
                                                            </span>

                                                            <strong>
                                                                {formatearMoneda(
                                                                    liquidacion.monto_academia,
                                                                )}
                                                            </strong>
                                                        </div>
                                                    </div>
                                                </article>
                                            );
                                        })}
                                    </div>
                                </>
                            )}
                        </div>
                    </section>
                )}

                {/* ================================================== */}
                {/* PERFIL */}
                {/* ================================================== */}

                {seccion === "perfil" && (
                    <section className="dashboard-section">

                        {/* INFORMACIÓN PERSONAL */}

                        <div className="dashboard-card">
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        PERFIL
                                    </span>

                                    <h2>Mi perfil</h2>

                                    <p>
                                        Consultá tu información personal y tus datos de cobro.
                                    </p>
                                </div>
                            </div>

                            {errorProfesor ? (
                                <div
                                    className="dashboard-warning"
                                    style={{ whiteSpace: "pre-line" }}
                                >
                                    ⚠️ {errorProfesor}
                                </div>
                            ) : (
                                <div className="profile-info">

                                    <div className="profile-row">
                                        <span>Nombre</span>

                                        <strong>
                                            {profesor?.nombre ??
                                                usuario?.nombre ??
                                                "-"}
                                        </strong>
                                    </div>

                                    <div className="profile-row">
                                        <span>Apellido</span>

                                        <strong>
                                            {profesor?.apellido ??
                                                usuario?.apellido ??
                                                "-"}
                                        </strong>
                                    </div>

                                    <div className="profile-row">
                                        <span>ID Profesor</span>

                                        <strong>
                                            {idProfesor ?? "-"}
                                        </strong>
                                    </div>

                                    <div className="profile-row">
                                        <span>Usuario</span>

                                        <strong>
                                            {usuario?.username ??
                                                usuario?.email ??
                                                "-"}
                                        </strong>
                                    </div>

                                    <div className="profile-row">
                                        <span>Estado</span>

                                        <strong>Activo</strong>
                                    </div>

                                </div>
                            )}
                        </div>

                        {/* DATOS DE COBRO */}

                        <div
                            className="dashboard-card"
                            style={{ marginTop: "25px" }}
                        >
                            <div className="card-header">
                                <div>
                                    <span className="section-label">
                                        MERCADO PAGO
                                    </span>

                                    <h2>Datos de cobro</h2>

                                    <p>
                                        Configurá el alias de Mercado Pago donde querés
                                        recibir tus pagos.
                                    </p>
                                </div>
                            </div>

                            {loadingCuentaMP ? (
                                <div className="loading">
                                    Cargando tus datos de cobro...
                                </div>
                            ) : (
                                <>
                                    {errorCuentaMP && (
                                        <div
                                            className="dashboard-warning"
                                            style={{
                                                whiteSpace: "pre-line",
                                                marginBottom: "20px",
                                            }}
                                        >
                                            ⚠️ {errorCuentaMP}
                                        </div>
                                    )}

                                    <div className="profile-info">

                                        <div className="profile-row">
                                            <span>Estado de configuración</span>

                                            <strong>
                                                {aliasMPGuardado
                                                    ? "Configurado"
                                                    : "Pendiente de configurar"}
                                            </strong>
                                        </div>

                                        <div
                                            style={{
                                                marginTop: "20px",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: "10px",
                                            }}
                                        >
                                            <label
                                                htmlFor="alias-mercado-pago"
                                                style={{ fontWeight: 600 }}
                                            >
                                                Alias de Mercado Pago
                                            </label>

                                            <input
                                                id="alias-mercado-pago"
                                                type="text"
                                                value={aliasMP}
                                                onChange={(e) =>
                                                    setAliasMP(e.target.value)
                                                }
                                                placeholder="Ejemplo: nombre.apellido.mp"
                                                maxLength={100}
                                                disabled={guardandoAliasMP}
                                            />

                                            <small>
                                                Ingresá el alias de la cuenta donde
                                                querés recibir tus liquidaciones.
                                            </small>
                                        </div>

                                        <div
                                            style={{
                                                marginTop: "20px",
                                                display: "flex",
                                                flexWrap: "wrap",
                                                gap: "12px",
                                            }}
                                        >
                                            <button
                                                className="primary-button"
                                                onClick={() =>
                                                    void ejecutarGuardarAliasMP()
                                                }
                                                disabled={
                                                    guardandoAliasMP ||
                                                    !aliasMP.trim() ||
                                                    aliasMP.trim() === aliasMPGuardado
                                                }
                                            >
                                                {guardandoAliasMP
                                                    ? "Guardando..."
                                                    : aliasMPGuardado
                                                    ? "Actualizar alias"
                                                    : "Guardar alias"}
                                            </button>

                                            {aliasMP !== aliasMPGuardado && (
                                                <button
                                                    className="outline-button"
                                                    onClick={() =>
                                                        setAliasMP(aliasMPGuardado)
                                                    }
                                                    disabled={guardandoAliasMP}
                                                >
                                                    Cancelar cambios
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div
                                        className="dashboard-warning"
                                        style={{
                                            marginTop: "20px",
                                        }}
                                    >
                                        <strong>Importante:</strong> verificá que el alias
                                        corresponda a tu cuenta de Mercado Pago. Guardar
                                        este dato no implica que se haya realizado una
                                        transferencia.
                                    </div>
                                </>
                            )}
                        </div>

                    </section>
                )}

            </main>
        </div>
    );
};

export default ProfesorDashboard;