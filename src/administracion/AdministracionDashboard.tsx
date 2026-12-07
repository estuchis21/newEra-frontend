
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";

import {
  obtenerAlumnosAdmin,
  obtenerCuotasPendientesAdmin,
  obtenerDashboardAdmin,
  obtenerGruposAdmin,
  obtenerPagosRecientesAdmin,
  type AdminDashboard,
} from "../services/administracion.service";

import {
  obtenerDisciplinas,
  crearDisciplina,
} from "../services/disciplinas.service";


import { type Disciplina } from "../services/administracion.service";

import LiquidacionesAdmin from "./LiquidacionesAdmin";
import "./AdministracionDashboard.css";

type Seccion =
  | "inicio"
  | "alumnos"
  | "grupos"
  | "disciplinas"
  | "cuotas"
  | "pagos"
  | "liquidaciones";

const dinero = (valor: number | string | null | undefined) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  }).format(Number(valor) || 0);

export default function AdministracionDashboard() {
  const navigate = useNavigate();

  const [usuario, setUsuario] = useState<any>(null);
  const [seccion, setSeccion] = useState<Seccion>("inicio");

  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [alumnos, setAlumnos] = useState<any[]>([]);
  const [grupos, setGrupos] = useState<any[]>([]);
  const [cuotas, setCuotas] = useState<any[]>([]);
  const [pagos, setPagos] = useState<any[]>([]);

  // Estados de disciplinas
  const [disciplinas, setDisciplinas] = useState<Disciplina[]>([]);
  const [nuevaDisciplina, setNuevaDisciplina] = useState("");
  const [guardandoDisciplina, setGuardandoDisciplina] = useState(false);
  const [cargandoDisciplinas, setCargandoDisciplinas] = useState(false);

  const [buscar, setBuscar] = useState("");
  const [cargando, setCargando] = useState(true);

  const idUsuario = Number(usuario?.id_usuario);

  // =====================================================
  // CARGAR INFORMACIÓN GENERAL
  // =====================================================

  const cargar = async () => {
    if (!Number.isInteger(idUsuario) || idUsuario <= 0) return;

    try {
      setCargando(true);

      const [d, a, g, c, p] = await Promise.all([
        obtenerDashboardAdmin(idUsuario),
        obtenerAlumnosAdmin(idUsuario),
        obtenerGruposAdmin(idUsuario),
        obtenerCuotasPendientesAdmin(idUsuario),
        obtenerPagosRecientesAdmin(idUsuario),
      ]);

      setDashboard(d);
      setAlumnos(Array.isArray(a) ? a : []);
      setGrupos(Array.isArray(g) ? g : []);
      setCuotas(Array.isArray(c) ? c : []);
      setPagos(Array.isArray(p) ? p : []);
    } catch (error) {
      console.error(error);

      await Swal.fire({
        icon: "error",
        title: "Acceso denegado",
        text: "No se pudo cargar el panel administrativo.",
        confirmButtonText: "Volver",
      });

      navigate("/");
    } finally {
      setCargando(false);
    }
  };

  // =====================================================
  // CARGAR DISCIPLINAS
  // =====================================================

  const cargarDisciplinas = async () => {
    try {
      setCargandoDisciplinas(true);

      const resultado = await obtenerDisciplinas();

      setDisciplinas(
        Array.isArray(resultado) ? resultado : []
      );
    } catch (error) {
      console.error("Error al cargar disciplinas:", error);

      await Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudieron obtener las disciplinas.",
      });
    } finally {
      setCargandoDisciplinas(false);
    }
  };

  // =====================================================
  // CREAR DISCIPLINA
  // =====================================================

  const guardarDisciplina = async () => {
    const nombre = nuevaDisciplina.trim();

    if (!nombre) {
      await Swal.fire({
        icon: "warning",
        title: "Campo obligatorio",
        text: "Ingresá el nombre de la disciplina.",
      });

      return;
    }

    try {
      setGuardandoDisciplina(true);

      await crearDisciplina(nombre);

      setNuevaDisciplina("");

      await cargarDisciplinas();

      await Swal.fire({
        icon: "success",
        title: "Disciplina agregada",
        text: "La disciplina se creó correctamente.",
      });
    } catch (error: any) {
      console.error("Error al crear disciplina:", error);

      const mensaje = error.response?.data?.message;

      await Swal.fire({
        icon: "error",
        title: "No se pudo crear",
        text: Array.isArray(mensaje)
          ? mensaje.join(", ")
          : mensaje || "Ocurrió un error al crear la disciplina.",
      });
    } finally {
      setGuardandoDisciplina(false);
    }
  };

  // =====================================================
  // CONTROL DE SESIÓN
  // =====================================================

  useEffect(() => {
    const guardado = localStorage.getItem("usuario");

    if (!guardado) {
      navigate("/login");
      return;
    }

    try {
      const parsed = JSON.parse(guardado);

      setUsuario(parsed);

      if (Number(parsed.id_rol) !== 1) {
        navigate("/");
      }
    } catch {
      localStorage.removeItem("usuario");
      navigate("/login");
    }
  }, [navigate]);

  // =====================================================
  // CARGA INICIAL
  // =====================================================

  useEffect(() => {
    if (idUsuario) {
      void cargar();
    }
  }, [idUsuario]);

  // =====================================================
  // FILTRAR ALUMNOS
  // =====================================================

  const alumnosFiltrados = useMemo(() => {
    const termino = buscar.trim().toLowerCase();

    if (!termino) return alumnos;

    return alumnos.filter((alumno) =>
      `${alumno.nombre} ${alumno.apellido} ${alumno.email} ${alumno.dni ?? ""}`
        .toLowerCase()
        .includes(termino)
    );
  }, [alumnos, buscar]);

  // =====================================================
  // CERRAR SESIÓN
  // =====================================================

  const cerrarSesion = () => {
    localStorage.removeItem("usuario");
    localStorage.removeItem("token");
    navigate("/login");
  };

  // =====================================================
  // CARGANDO
  // =====================================================

  if (cargando && !dashboard) {
    return (
      <div className="admin-loading">
        Cargando panel administrativo...
      </div>
    );
  }

  // =====================================================
  // TÍTULOS
  // =====================================================

  const titulos: Record<Seccion, string> = {
    inicio: "Resumen general",
    alumnos: "Alumnos",
    grupos: "Grupos",
    disciplinas: "Gestión de disciplinas",
    cuotas: "Cuotas pendientes",
    pagos: "Pagos recientes",
    liquidaciones: "Liquidaciones de profesores",
  };

  // =====================================================
  // DASHBOARD
  // =====================================================

  return (
    <div className="admin-dashboard">

      {/* ============================================= */}
      {/* SIDEBAR */}
      {/* ============================================= */}

      <aside className="admin-sidebar">

        <div>
          <span className="admin-kicker">
            NEW ERA ACADEMY
          </span>

          <h1>Administración</h1>

          <p>
            {usuario?.nombre} {usuario?.apellido}
          </p>
        </div>

        <nav>

          <button
            className={seccion === "inicio" ? "active" : ""}
            onClick={() => setSeccion("inicio")}
          >
            Resumen
          </button>

          <button
            className={seccion === "alumnos" ? "active" : ""}
            onClick={() => setSeccion("alumnos")}
          >
            Alumnos
          </button>

          <button
            className={seccion === "grupos" ? "active" : ""}
            onClick={() => setSeccion("grupos")}
          >
            Grupos
          </button>

          <button
            className={seccion === "disciplinas" ? "active" : ""}
            onClick={() => {
              setSeccion("disciplinas");
              void cargarDisciplinas();
            }}
          >
            Disciplinas
          </button>

          <button
            className={seccion === "cuotas" ? "active" : ""}
            onClick={() => setSeccion("cuotas")}
          >
            Cuotas
          </button>

          <button
            className={seccion === "pagos" ? "active" : ""}
            onClick={() => setSeccion("pagos")}
          >
            Pagos
          </button>

          <button
            className={seccion === "liquidaciones" ? "active" : ""}
            onClick={() => setSeccion("liquidaciones")}
          >
            Liquidaciones
          </button>

        </nav>

        <button
          className="admin-logout"
          onClick={cerrarSesion}
        >
          Cerrar sesión
        </button>

      </aside>

      {/* ============================================= */}
      {/* CONTENIDO PRINCIPAL */}
      {/* ============================================= */}

      <main className="admin-main">

        <header className="admin-header">

          <div>
            <span className="admin-kicker">
              PANEL DE CONTROL
            </span>

            <h2>{titulos[seccion]}</h2>
          </div>

          {seccion !== "liquidaciones" && (
            <button
              className="admin-refresh"
              onClick={() => {
                if (seccion === "disciplinas") {
                  void cargarDisciplinas();
                } else {
                  void cargar();
                }
              }}
              disabled={
                cargando ||
                cargandoDisciplinas
              }
            >
              {cargando || cargandoDisciplinas
                ? "Actualizando..."
                : "Actualizar"}
            </button>
          )}

        </header>

        {/* =========================================== */}
        {/* INICIO - RESUMEN GENERAL */}
        {/* =========================================== */}

        {seccion === "inicio" && dashboard && (
          <>

            <section className="admin-stats">

              <article>
                <span>Alumnos</span>
                <strong>{dashboard.alumnos}</strong>
              </article>

              <article>
                <span>Profesores</span>
                <strong>{dashboard.profesores}</strong>
              </article>

              <article>
                <span>Grupos activos</span>
                <strong>{dashboard.grupos}</strong>
              </article>

              <article>
                <span>Clases hoy</span>
                <strong>{dashboard.clasesHoy}</strong>
              </article>

              <article>
                <span>Cuotas pendientes</span>
                <strong>{dashboard.cuotasPendientes}</strong>
              </article>

              <article>
                <span>Deuda registrada</span>
                <strong>
                  {dinero(dashboard.montoPendiente)}
                </strong>
              </article>

              <article>
                <span>Pagos aprobados</span>
                <strong>{dashboard.pagosAprobados}</strong>
              </article>

              <article>
                <span>Ingresos registrados</span>
                <strong>
                  {dinero(dashboard.ingresos)}
                </strong>
              </article>

            </section>

            <section className="admin-grid-two">

              <div className="admin-card">

                <span className="admin-kicker">
                  ASISTENCIA
                </span>

                <h3>Asistencia acumulada</h3>

                <div className="admin-progress-row">
                  <span>Presentes</span>
                  <strong>
                    {dashboard.asistencia.presentes}
                  </strong>
                </div>

                <div className="admin-progress-row">
                  <span>Ausentes</span>
                  <strong>
                    {dashboard.asistencia.ausentes}
                  </strong>
                </div>

              </div>

              <div className="admin-card">

                <span className="admin-kicker">
                  OPERACIÓN
                </span>

                <h3>Acciones rápidas</h3>

                <div className="admin-actions">

                  <button onClick={() => setSeccion("alumnos")}>
                    Buscar alumno
                  </button>

                  <button onClick={() => setSeccion("grupos")}>
                    Ver ocupación
                  </button>

                  <button onClick={() => setSeccion("disciplinas")}>
                    Gestionar disciplinas
                  </button>

                  <button onClick={() => setSeccion("cuotas")}>
                    Revisar deuda
                  </button>

                  <button onClick={() => setSeccion("pagos")}>
                    Ver pagos
                  </button>

                  <button onClick={() => setSeccion("liquidaciones")}>
                    Gestionar liquidaciones
                  </button>

                </div>

              </div>

            </section>

          </>
        )}

        {/* =========================================== */}
        {/* ALUMNOS */}
        {/* =========================================== */}

        {seccion === "alumnos" && (
          <section className="admin-card">

            <div className="admin-toolbar">

              <input
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                placeholder="Buscar por nombre, email o DNI..."
              />

            </div>

            <div className="admin-table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Alumno</th>
                    <th>Email</th>
                    <th>DNI</th>
                    <th>Grupos</th>
                    <th>Créditos aprox.</th>
                  </tr>
                </thead>

                <tbody>

                  {alumnosFiltrados.map((alumno) => (
                    <tr key={alumno.id_alumno}>

                      <td>
                        {alumno.nombre} {alumno.apellido}
                      </td>

                      <td>{alumno.email}</td>

                      <td>{alumno.dni || "-"}</td>

                      <td>{alumno.grupos_activos}</td>

                      <td>{alumno.creditos_aprox}</td>

                    </tr>
                  ))}

                </tbody>

              </table>

              {alumnosFiltrados.length === 0 && (
                <p className="admin-empty">
                  No hay alumnos para mostrar.
                </p>
              )}

            </div>

          </section>
        )}

        {/* =========================================== */}
        {/* GRUPOS */}
        {/* =========================================== */}

        {seccion === "grupos" && (
          <section className="admin-card">

            <div className="admin-table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Disciplina</th>
                    <th>Nivel</th>
                    <th>Profesor</th>
                    <th>Ocupación</th>
                    <th>Estado</th>
                  </tr>
                </thead>

                <tbody>

                  {grupos.map((grupo) => (
                    <tr key={grupo.id_grupo}>

                      <td>{grupo.disciplina}</td>

                      <td>{grupo.nivel}</td>

                      <td>{grupo.profesor}</td>

                      <td>
                        {grupo.alumnos} / {grupo.cupo_max}
                      </td>

                      <td>
                        {grupo.activo ? "Activo" : "Inactivo"}
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

              {grupos.length === 0 && (
                <p className="admin-empty">
                  No hay grupos para mostrar.
                </p>
              )}

            </div>

          </section>
        )}

        {/* =========================================== */}
        {/* DISCIPLINAS */}
        {/* =========================================== */}

        {seccion === "disciplinas" && (
          <section className="admin-card">

            <div className="admin-toolbar">

              <div>
                <span className="admin-kicker">
                  CONFIGURACIÓN ACADÉMICA
                </span>

                <h3>Agregar disciplina</h3>

                <p>
                  Registrá nuevas disciplinas para New Era Academy.
                </p>
              </div>

            </div>

            <div className="admin-discipline-form">

              <input
                type="text"
                value={nuevaDisciplina}
                onChange={(e) =>
                  setNuevaDisciplina(e.target.value)
                }
                placeholder="Ingresá el nombre de la disciplina..."
                maxLength={100}
                disabled={guardandoDisciplina}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    void guardarDisciplina();
                  }
                }}
              />

              <button
                onClick={() => void guardarDisciplina()}
                disabled={
                  guardandoDisciplina ||
                  !nuevaDisciplina.trim()
                }
              >
                {guardandoDisciplina
                  ? "Guardando..."
                  : "Agregar disciplina"}
              </button>

            </div>

            <div className="admin-table-wrap">

              <h3>Disciplinas registradas</h3>

              {cargandoDisciplinas ? (
                <p className="admin-empty">
                  Cargando disciplinas...
                </p>
              ) : (
                <>

                  <table>

                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Disciplina</th>
                      </tr>
                    </thead>

                    <tbody>

                      {disciplinas.map((disciplina) => (
                        <tr key={disciplina.id_disciplina}>

                          <td>
                            {disciplina.id_disciplina}
                          </td>

                          <td>
                            {disciplina.disciplina}
                          </td>

                        </tr>
                      ))}

                    </tbody>

                  </table>

                  {disciplinas.length === 0 && (
                    <p className="admin-empty">
                      Todavía no hay disciplinas registradas.
                    </p>
                  )}

                </>
              )}

            </div>

          </section>
        )}

        {/* =========================================== */}
        {/* CUOTAS PENDIENTES */}
        {/* =========================================== */}

        {seccion === "cuotas" && (
          <section className="admin-card">

            <div className="admin-table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Alumno</th>
                    <th>Período</th>
                    <th>Vencimiento</th>
                    <th>Monto</th>
                    <th>Estado</th>
                  </tr>
                </thead>

                <tbody>

                  {cuotas.map((cuota) => (
                    <tr key={cuota.id_cuota}>

                      <td>
                        {cuota.nombre} {cuota.apellido}
                      </td>

                      <td>{cuota.mes_anio}</td>

                      <td>
                        {cuota.vencimiento
                          ? new Date(
                              cuota.vencimiento
                            ).toLocaleDateString("es-AR")
                          : "-"}
                      </td>

                      <td>{dinero(cuota.monto)}</td>

                      <td>
                        <span className="admin-badge pending">
                          {cuota.estado}
                        </span>
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

              {cuotas.length === 0 && (
                <p className="admin-empty">
                  No hay cuotas pendientes.
                </p>
              )}

            </div>

          </section>
        )}

        {/* =========================================== */}
        {/* PAGOS RECIENTES */}
        {/* =========================================== */}

        {seccion === "pagos" && (
          <section className="admin-card">

            <div className="admin-table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Alumno</th>
                    <th>Monto</th>
                    <th>Fecha</th>
                    <th>Método</th>
                    <th>Mercado Pago</th>
                  </tr>
                </thead>

                <tbody>

                  {pagos.map((pago) => (
                    <tr key={pago.id_pago}>

                      <td>
                        {pago.nombre} {pago.apellido}
                      </td>

                      <td>{dinero(pago.monto)}</td>

                      <td>
                        {pago.fecha_pago
                          ? new Date(
                              pago.fecha_pago
                            ).toLocaleString("es-AR")
                          : "-"}
                      </td>

                      <td>{pago.metodo_pago || "-"}</td>

                      <td>{pago.id_mercado_pago || "-"}</td>

                    </tr>
                  ))}

                </tbody>

              </table>

              {pagos.length === 0 && (
                <p className="admin-empty">
                  Todavía no hay pagos registrados.
                </p>
              )}

            </div>

          </section>
        )}

        {/* =========================================== */}
        {/* LIQUIDACIONES */}
        {/* =========================================== */}

        {seccion === "liquidaciones" && (
          <LiquidacionesAdmin />
        )}

      </main>

    </div>
  );
}
