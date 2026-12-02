import React, { useEffect, useRef, useState } from "react";
import {
  loadAppData,
  supabase,
  supabaseConfigured,
  UI_KEY,
} from "./database.js";

const HOURS_OPTIONS = [5, 10, 15];
const DEFAULT_FILTERS = { tech: "Python", lvl: 4, h: 10 };

function readSavedUi() {
  try {
    const saved = JSON.parse(localStorage.getItem(UI_KEY));
    if (!saved || typeof saved !== "object") return {};
    const savedFilters = saved.F && typeof saved.F === "object" ? saved.F : null;
    const level = Number(savedFilters?.lvl);
    const hours = Number(savedFilters?.h);
    return {
      filters: savedFilters
        ? {
            tech: typeof savedFilters.tech === "string" ? savedFilters.tech || null : null,
            lvl: Number.isInteger(level) && level >= 1 && level <= 5 ? level : null,
            h: HOURS_OPTIONS.includes(hours) ? hours : null,
          }
        : DEFAULT_FILTERS,
      occupancy: Boolean(saved.oc),
    };
  } catch {
    return {};
  }
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(date) {
  return String(date).split("-").reverse().join("/");
}

function initials(name) {
  return name
    .replace(/[^A-Za-zÀ-ú ]/g, "")
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function strictSql(filters) {
  const conditions = [];
  if (filters.lvl) conditions.push(`ah.nivel >= ${filters.lvl}`);
  if (filters.h) conditions.push(`o.horas_livres >= ${filters.h}`);

  return `SELECT a.nome, ah.nivel, o.horas_livres
FROM public.aluno a
JOIN public.aluno_habilidade ah ON ah.aluno_id = a.id
JOIN public.habilidade h ON h.id = ah.habilidade_id${
    filters.tech ? ` AND h.nome = '${filters.tech.replace(/'/g, "''")}'` : ""
  }
JOIN public.vw_ocupacao_aluno o ON o.aluno_id = a.id${
    conditions.length ? `\nWHERE ${conditions.join("\n AND ")}` : ""
  }
ORDER BY o.taxa_ocupacao_pct ASC,
ah.nivel DESC,
a.data_atualizacao_perfil DESC`;
}

function App() {
  const [savedUi] = useState(readSavedUi);
  const [session, setSession] = useState(null);
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [initializationError, setInitializationError] = useState("");
  const [authMode, setAuthMode] = useState("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [selectedRole, setSelectedRole] = useState("aluno");
  const [authName, setAuthName] = useState("");
  const [authCourse, setAuthCourse] = useState("");
  const [authHours, setAuthHours] = useState(12);
  const [roleCheckRequired, setRoleCheckRequired] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [filters, setFilters] = useState(savedUi.filters || DEFAULT_FILTERS);
  const [showOccupancy, setShowOccupancy] = useState(savedUi.occupancy || false);
  const [openFilter, setOpenFilter] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [search, setSearch] = useState("");
  const [selectedHours, setSelectedHours] = useState({});
  const [sqlLog, setSqlLog] = useState([]);
  const [toast, setToast] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [capacityDraft, setCapacityDraft] = useState(12);
  const toastTimer = useRef(null);
  const capacityRequest = useRef(false);

  useEffect(() => {
    if (!supabaseConfigured || !supabase) {
      setIsLoading(false);
      return undefined;
    }

    let active = true;
    const { data: authData } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setAuthMessage("");
      }
    });

    supabase.auth.getSession().then(({ data: sessionData, error }) => {
      if (error) throw error;
      if (active) setSession(sessionData.session);
    }).catch((error) => {
      if (!active) return;
      console.error("Não foi possível verificar a sessão do Supabase.", error);
      setInitializationError(error.message || String(error));
      setIsLoading(false);
    });

    return () => {
      active = false;
      authData.subscription.unsubscribe();
      clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setData(null);
      setInitializationError("");
      setIsLoading(false);
      return;
    }
    refreshData(session.user.id);
  }, [session?.user?.id]);

  useEffect(() => {
    if (data?.me) setCapacityDraft(data.me.carga_horaria_semanal);
  }, [data?.me?.carga_horaria_semanal]);

  useEffect(() => {
    try {
      localStorage.setItem(
        UI_KEY,
        JSON.stringify({ F: filters, oc: showOccupancy }),
      );
    } catch (error) {
      console.error("Não foi possível salvar as preferências.", error);
      showToast("Não foi possível salvar as preferências neste navegador.");
    }
  }, [filters, showOccupancy]);

  async function refreshData(userId = session?.user?.id) {
    setIsLoading(true);
    setInitializationError("");
    try {
      setData(await loadAppData(userId));
      return true;
    } catch (error) {
      console.error("Não foi possível carregar os dados do Supabase.", error);
      setInitializationError(error.message || String(error));
      return false;
    } finally {
      setIsLoading(false);
    }
  }

  function showToast(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1800);
  }

  async function runMutation(operation, request, successMessage) {
    if (!supabase) {
      showToast("O Supabase não está configurado.");
      return false;
    }
    setIsSaving(true);
    try {
      const { error } = await request();
      if (error) throw error;
      setSqlLog((current) => [...current.slice(-7), operation]);
      if (!await refreshData()) return false;
      showToast(successMessage);
      return true;
    } catch (error) {
      console.error("Não foi possível salvar no Supabase.", error);
      showToast(`Não foi possível salvar: ${error.message}`);
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  function levelName(level) {
    return data.levels.find((entry) => entry.nivel === level)?.nome || "Nível";
  }

  function levelLabel(level) {
    const name = levelName(level);
    return level === 5 ? name : `${name}+`;
  }

  function addSkill(id) {
    return runMutation(
      "INSERT INTO public.aluno_habilidade (aluno_id, habilidade_id, nivel)",
      () => supabase.from("aluno_habilidade").insert({
        aluno_id: data.me.id,
        habilidade_id: id,
        nivel: 1,
      }).select().single(),
      "Habilidade adicionada (nível 1)",
    );
  }

  function removeSkill(id) {
    return runMutation(
      "DELETE FROM public.aluno_habilidade",
      () => supabase.from("aluno_habilidade")
        .delete()
        .eq("aluno_id", data.me.id)
        .eq("habilidade_id", id)
        .select()
        .single(),
      "Habilidade removida",
    );
  }

  function saveProfile() {
    return runMutation(
      "UPDATE public.aluno SET data_atualizacao_perfil",
      () => supabase.from("aluno")
        .update({ data_atualizacao_perfil: today() })
        .eq("id", data.me.id)
        .select()
        .single(),
      "Perfil salvo",
    );
  }

  function changeFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
    setOpenFilter(null);
    setConfirmId(null);
  }

  function setFilterLevel(skillId, level) {
    return runMutation(
      "UPDATE public.aluno_habilidade SET nivel",
      () => supabase.from("aluno_habilidade")
        .update({ nivel: level })
        .eq("aluno_id", data.me.id)
        .eq("habilidade_id", skillId)
        .select()
        .single(),
      "Nível atualizado",
    );
  }

  function changeCapacity() {
    if (capacityRequest.current) return;
    if (capacityDraft === data.me.carga_horaria_semanal) return;
    if (capacityDraft < data.occupancy.find((entry) => entry.aluno_id === data.me.id).horas_alocadas) {
      showToast("A carga horária não pode ser menor que as horas já alocadas.");
      setCapacityDraft(data.me.carga_horaria_semanal);
      return;
    }
    const request = runMutation(
      "UPDATE public.aluno SET carga_horaria_semanal",
      () => supabase.from("aluno")
        .update({ carga_horaria_semanal: capacityDraft })
        .eq("id", data.me.id)
        .select()
        .single(),
      "Carga horária atualizada",
    );
    capacityRequest.current = true;
    return request.finally(() => {
      capacityRequest.current = false;
    });
  }

  function candidateMatch(candidate) {
    const skillList = filters.tech
      ? candidate.sk.filter((skill) => skill.n === filters.tech)
      : candidate.sk;
    let total = 0;
    let matched = 0;
    if (filters.tech) {
      total += 1;
      if (skillList.length) matched += 1;
    }
    if (filters.lvl) {
      total += 1;
      if (skillList.some((skill) => skill.l >= filters.lvl)) matched += 1;
    }
    if (filters.h) {
      total += 1;
      if (candidate.hl >= filters.h) matched += 1;
    }
    return total ? Math.round((100 * matched) / total) : 100;
  }

  function selectedSkillLevel(candidate) {
    const skills = filters.tech
      ? candidate.sk.filter((skill) => skill.n === filters.tech)
      : candidate.sk;
    return Math.max(0, ...skills.map((skill) => skill.l));
  }

  function candidateMatchesSearch(candidate) {
    const term = search.trim().toLowerCase();
    return !term || [candidate.nome, candidate.curso, ...candidate.sk.map((skill) => skill.n)]
      .some((value) => value.toLowerCase().includes(term));
  }

  function hoursFor(candidate) {
    return Math.max(
      1,
      Math.min(selectedHours[candidate.id] || 10, Math.max(1, candidate.hl)),
    );
  }

  function changeAllocationHours(id, delta) {
    const candidate = data.candidates.find((entry) => entry.id === id);
    const nextHours = Math.max(
      1,
      Math.min(Math.max(1, candidate.hl), hoursFor(candidate) + delta),
    );
    setSelectedHours((current) => ({ ...current, [id]: nextHours }));
  }

  async function confirmAllocation(id) {
    const candidate = data.candidates.find((entry) => entry.id === id);
    const hours = hoursFor(candidate);
    const saved = await runMutation(
      "INSERT INTO public.alocacao",
      () => supabase.from("alocacao").insert({
        aluno_id: id,
        projeto_id: 1,
        horas_semanais: hours,
        data_inicio: today(),
        ativa: true,
      }).select().single(),
      `${candidate.nome.split(" ")[0]} alocado(a): ${hours} h`,
    );
    if (saved) {
      setConfirmId(null);
    }
  }

  function endAllocation(id) {
    return runMutation(
      "UPDATE public.alocacao SET ativa = false, data_fim",
      () => supabase.from("alocacao")
        .update({ ativa: false, data_fim: today() })
        .eq("aluno_id", id)
        .eq("projeto_id", 1)
        .eq("ativa", true)
        .select()
        .single(),
      "Alocação encerrada",
    );
  }

  async function authenticate(event) {
    event.preventDefault();
    if (!supabase) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const email = authEmail.trim();
      if (authMode === "signup") {
        setRoleCheckRequired(false);
        const { data: result, error } = await supabase.auth.signUp({
          email,
          password: authPassword,
          options: {
            data: {
              tipo_usuario: selectedRole,
              nome: authName.trim(),
              curso: authCourse.trim(),
              carga_horaria_semanal: authHours,
            },
          },
        });
        if (error) throw error;
        if (!result.session) {
          setAuthMessage(selectedRole === "gestor"
            ? "Solicitação de acesso gestor criada. Confirme seu e-mail; o acesso precisa ser aprovado."
            : "Conta criada. Confirme seu e-mail e depois entre.");
        }
      } else {
        setRoleCheckRequired(true);
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password: authPassword,
        });
        if (error) throw error;
      }
    } catch (error) {
      console.error("A autenticação no Supabase falhou.", error);
      setAuthMessage(error.message || "Não foi possível autenticar.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    try {
      setRoleCheckRequired(false);
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (error) {
      console.error("Não foi possível encerrar a sessão.", error);
      showToast(`Não foi possível sair: ${error.message}`);
    }
  }

  if (!supabaseConfigured) {
    return (
      <main className="wrap">
        <div className="card">
          <b>Configure o Supabase</b>
          <div className="sub" style={{ marginTop: 6 }}>
            Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env local e nas variáveis do projeto Vercel.
          </div>
        </div>
      </main>
    );
  }

  if (initializationError) {
    return (
      <main className="wrap">
        <div className="card">
          <b>Não foi possível conectar ao Supabase.</b>
          <div className="sub" style={{ marginTop: 6 }}>{initializationError}</div>
          {session ? (
            <button className="btn" onClick={() => refreshData()} type="button">
              Tentar novamente
            </button>
          ) : (
            <button className="btn" onClick={() => window.location.reload()} type="button">
              Recarregar
            </button>
          )}
          {session && (
            <button className="btn" onClick={signOut} type="button">
              Sair
            </button>
          )}
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <>
        <main className="wrap">
          <form className="card auth-card" onSubmit={authenticate}>
            <h1>{authMode === "signup" ? "Criar conta" : "Entrar no LEDS"}</h1>
            <p className="sub">
              {authMode === "signup"
                ? "Escolha o tipo de conta. O acesso será aplicado de forma segura pelo sistema."
                : "Informe seu tipo de conta; as permissões cadastradas serão verificadas após o login."}
            </p>
            <label className="auth-field">
              <span>Tipo de acesso</span>
              <select value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)}>
                <option value="aluno">Aluno</option>
                <option value="gestor">Gestor</option>
              </select>
            </label>
            {authMode === "signup" && selectedRole === "aluno" && (
              <>
                <label className="auth-field">
                  <span>Nome</span>
                  <input
                    autoComplete="name"
                    maxLength="120"
                    value={authName}
                    onChange={(event) => setAuthName(event.target.value)}
                    required
                  />
                </label>
                <label className="auth-field">
                  <span>Curso</span>
                  <input
                    maxLength="100"
                    value={authCourse}
                    onChange={(event) => setAuthCourse(event.target.value)}
                    required
                  />
                </label>
                <label className="auth-field">
                  <span>Carga horária semanal</span>
                  <input
                    type="number"
                    min="1"
                    max="40"
                    value={authHours}
                    onChange={(event) => setAuthHours(Number(event.target.value))}
                    required
                  />
                </label>
              </>
            )}
            {authMode === "signup" && selectedRole === "gestor" && (
              <p className="auth-note">
                Contas de gestor começam pendentes e só terão acesso após aprovação de um gestor autorizado.
              </p>
            )}
            <label className="auth-field">
              <span>E-mail</span>
              <input
                type="email"
                autoComplete="email"
                maxLength="320"
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                required
              />
            </label>
            <label className="auth-field">
              <span>Senha</span>
              <input
                type="password"
                autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                minLength="6"
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                required
              />
            </label>
            {authMessage && <p className="auth-message" role="status">{authMessage}</p>}
            <button className="btn" disabled={authBusy} type="submit">
              {authBusy ? "Aguarde…" : authMode === "signup" ? "Criar conta" : "Entrar"}
            </button>
            <button
              className="auth-switch"
              onClick={() => {
                setAuthMode(authMode === "signup" ? "login" : "signup");
                setAuthMessage("");
                setRoleCheckRequired(false);
              }}
              type="button"
            >
              {authMode === "signup" ? "Já tem conta? Entrar" : "Criar uma conta"}
            </button>
          </form>
        </main>
      </>
    );
  }

  if (isLoading || !data) {
    return (
      <main className="wrap">
        <div className="card sub">Carregando dados do Supabase…</div>
      </main>
    );
  }

  const isManager = data.profile.tipo_usuario === "gestor";
  const actualRole = data.profile.tipo_usuario === "aluno" ? "aluno" : "gestor";
  if (roleCheckRequired && actualRole !== selectedRole) {
    return (
      <main className="wrap">
        <div className="card auth-card">
          <h1>Tipo de acesso não corresponde</h1>
          <p className="sub">
            Esta conta está cadastrada como {actualRole === "gestor" ? "gestor" : "aluno"}. Saia e entre novamente escolhendo o tipo correto.
          </p>
          <button className="btn" onClick={signOut} type="button">Sair</button>
        </div>
      </main>
    );
  }

  if (data.profile.tipo_usuario === "gestor_pendente") {
    return (
      <main className="wrap">
        <div className="card auth-card">
          <h1>Acesso de gestor pendente</h1>
          <p className="sub">
            Sua conta ainda não pode consultar os dados dos alunos. Um gestor autorizado precisa aprovar seu acesso.
          </p>
          <button className="btn" onClick={() => refreshData()} type="button">Verificar aprovação</button>
          <button className="auth-switch" onClick={signOut} type="button">Sair</button>
        </div>
      </main>
    );
  }

  const levels = data.levels;
  const skills = data.skills;
  const availableSkills = skills.filter((skill) => !data.mine.some((item) => item.id === skill.id));
  const currentOccupancy = data.me
    ? data.occupancy.find((entry) => entry.aluno_id === data.me.id) || {
      carga_horaria_semanal: data.me.carga_horaria_semanal,
      horas_alocadas: 0,
      horas_livres: data.me.carga_horaria_semanal,
      taxa_ocupacao_pct: 0,
    }
    : null;

  function renderProfile() {
    return (
      <div className="pg">
        <div className="a-who">
          <div className="who">
            <div className="av">{initials(data.me.nome)}</div>
            <div>
              <b>{data.me.nome}</b>
              <div className="sub">{data.me.curso} · LEDS / IFES</div>
              <div className="sub">{data.me.email}</div>
            </div>
          </div>
        </div>
        <div className="a-av">
          <div className="card">
            <div className="between">
              <b style={{ fontSize: 15 }}>Carga horária semanal</b>
              <span className="big"><span>{capacityDraft}</span> h</span>
            </div>
            <input
              type="range"
              min={Math.max(1, currentOccupancy.horas_alocadas)}
              max="40"
              value={capacityDraft}
              aria-label="Carga horária semanal"
              onChange={(event) => setCapacityDraft(Number(event.target.value))}
              onPointerUp={changeCapacity}
              onKeyUp={changeCapacity}
              onBlur={changeCapacity}
            />
            <div className="sub">
              {currentOccupancy.horas_alocadas} h alocadas · {currentOccupancy.horas_livres} h livres
              {" "}({String(currentOccupancy.taxa_ocupacao_pct).replace(".", ",")}% ocupado)
            </div>
            <div className="sub" style={{ marginTop: 4 }}>
              Perfil atualizado em {formatDate(data.me.data_atualizacao_perfil)}
            </div>
          </div>
        </div>
        <div className="a-sec">
          <div className="sec">
            <span>Minhas habilidades</span>
            <span>{data.mine.length} de {skills.length}</span>
          </div>
        </div>
        <div className="sk a-sk">
          {data.mine.length ? data.mine.map((skill) => (
            <div className="card" key={skill.id}>
              <div className="between">
                <div className="item">
                  <div className="ini">{initials(skill.nome)}</div>
                  <div>
                    <b>{skill.nome}</b>
                    <div className="sub">{skill.categoria}</div>
                  </div>
                </div>
                <button
                  className="rmb"
                  aria-label={`Remover ${skill.nome}`}
                  disabled={isSaving}
                  onClick={() => removeSkill(skill.id)}
                  type="button"
                >
                  ✕
                </button>
              </div>
              <div className="lv" role="group" aria-label={`Nível de ${skill.nome}`}>
                {[1, 2, 3, 4, 5].map((level) => (
                  <button
                    className={skill.nivel === level ? "on" : skill.nivel > level ? "f" : ""}
                    aria-pressed={skill.nivel === level}
                    title={`${levels[level - 1].nome}: ${levels[level - 1].descricao}`}
                    disabled={isSaving}
                    onClick={() => setFilterLevel(skill.id, level)}
                    type="button"
                    key={level}
                  >
                    {level}
                  </button>
                ))}
              </div>
              <div className="sub" style={{ marginTop: 8 }}>
                Nível {skill.nivel} · {levels[skill.nivel - 1].nome}
              </div>
            </div>
          )) : (
            <div className="card sub">Nenhuma habilidade cadastrada. Adicione pelo catálogo.</div>
          )}
        </div>
        <div className="a-cat">
          <div className="card">
            <b style={{ fontSize: 15 }}>Projeto(s) escolhido(s) pelo gestor</b>
            {data.allocations.length ? data.allocations.map((allocation) => {
              const project = data.projects.find((entry) => entry.id === allocation.projeto_id);
              return (
                <div className="sub" style={{ marginTop: 8 }} key={allocation.id}>
                  <b>{project?.nome || "Projeto"}</b>
                  {" · "}{allocation.horas_semanais} h/semana
                  {" · início em "}{formatDate(allocation.data_inicio)}
                </div>
              );
            }) : (
              <div className="sub" style={{ marginTop: 8 }}>
                Você ainda não foi alocado(a) a um projeto.
              </div>
            )}
          </div>
          <div className="card">
            <div className="between">
              <b style={{ fontSize: 15 }}>Catálogo de habilidades</b>
              <span className="sub">{data.mine.length} de {skills.length}</span>
            </div>
            <div className="sub" style={{ margin: "4px 0 12px" }}>
              {levels.map((level) => `${level.nivel} ${level.nome}`).join(" · ")}
            </div>
            {availableSkills.length ? (
              <div className="chips">
                {availableSkills.map((skill) => (
                  <button
                    className="chip"
                    title={skill.categoria}
                    disabled={isSaving}
                    onClick={() => addSkill(skill.id)}
                    type="button"
                    key={skill.id}
                  >
                    + {skill.nome}
                  </button>
                ))}
              </div>
            ) : <div className="sub">Catálogo completo</div>}
          </div>
        </div>
        <div className="a-save">
          <button className="btn" disabled={isSaving} onClick={saveProfile} type="button">
            Salvar perfil
          </button>
        </div>
      </div>
    );
  }

  function renderFilters() {
    const labels = {
      tech: filters.tech,
      lvl: filters.lvl && levelLabel(filters.lvl),
      h: filters.h && `${filters.h} h+`,
    };
    const filterKeys = ["tech", "lvl", "h"];
    const missingFilters = filterKeys.filter((key) => !filters[key]);
    let options = null;

    if (openFilter === "tech") {
      options = skills.map((skill) => (
        <button
          className={`opt${filters.tech === skill.nome ? " on" : ""}`}
          onClick={() => changeFilter("tech", skill.nome)}
          type="button"
          key={skill.id}
        >
          {skill.nome}
        </button>
      ));
    } else if (openFilter === "lvl") {
      options = levels.map((level) => (
        <button
          className={`opt${filters.lvl === level.nivel ? " on" : ""}`}
          onClick={() => changeFilter("lvl", level.nivel)}
          type="button"
          key={level.nivel}
        >
          {levelLabel(level.nivel)}
        </button>
      ));
    } else if (openFilter === "h") {
      options = HOURS_OPTIONS.map((hours) => (
        <button
          className={`opt${filters.h === hours ? " on" : ""}`}
          onClick={() => changeFilter("h", hours)}
          type="button"
          key={hours}
        >
          {hours} h+
        </button>
      ));
    } else if (openFilter === "add") {
      options = [
        ["tech", "Tecnologia"],
        ["lvl", "Nível mínimo"],
        ["h", "Horas livres"],
      ].filter(([key]) => !filters[key]).map(([key, label]) => (
        <button
          className="opt"
          onClick={() => {
            setFilters((current) => ({
              ...current,
              [key]: key === "tech" ? "Python" : key === "lvl" ? 4 : 10,
            }));
            setOpenFilter(key);
          }}
          type="button"
          key={key}
        >
          {label}
        </button>
      ));
    }

    if (openFilter && openFilter !== "add") {
      options = [
        ...options,
        <button
          className="opt rm"
          onClick={() => changeFilter(openFilter, null)}
          type="button"
          key="remove"
        >
          Remover filtro
        </button>,
      ];
    }

    return (
      <>
        <div className="chips">
          {filterKeys.filter((key) => filters[key]).map((key) => (
            <button
              className="chip on"
              aria-expanded={openFilter === key}
              onClick={() => setOpenFilter(openFilter === key ? null : key)}
              type="button"
              key={key}
            >
              {labels[key]} ▾
            </button>
          ))}
          {missingFilters.length > 0 && (
            <button
              className="chip x"
              aria-expanded={openFilter === "add"}
              onClick={() => setOpenFilter(openFilter === "add" ? null : "add")}
              type="button"
            >
              + Filtro
            </button>
          )}
        </div>
        {options?.length > 0 && <div className="pick">{options}</div>}
      </>
    );
  }

  function renderResults() {
    const allocations = (id) => data.allocations.find((entry) => entry.aluno_id === id);
    const results = data.candidates
      .map((candidate) => ({ candidate, match: candidateMatch(candidate) }))
      .filter(({ candidate, match }) => match > 0 && candidateMatchesSearch(candidate))
      .sort((a, b) =>
        b.match - a.match
        || a.candidate.taxa - b.candidate.taxa
        || selectedSkillLevel(b.candidate) - selectedSkillLevel(a.candidate)
        || b.candidate.dt.localeCompare(a.candidate.dt));

    return (
      <>
        <div className="sec l">
          <span>
            {results.length === 1
              ? "1 perfil encontrado"
              : `${results.length} perfis encontrados`}
          </span>
          <span>Por match</span>
        </div>
        {!results.length ? (
          <div className="card">
            <b>Nenhum perfil encontrado</b>
            <div className="sub" style={{ marginTop: 6 }}>Remova um filtro ou mude os valores.</div>
          </div>
        ) : results.map(({ candidate, match }, index) => {
          const allocation = allocations(candidate.id);
          const hours = hoursFor(candidate);
          const firstName = candidate.nome.split(" ")[0];
          return (
            <article className={`card${index === 0 && match === 100 ? " best" : ""}`} key={candidate.id}>
              <div className="between">
                <div className="item">
                  <div className="av s">{initials(candidate.nome)}</div>
                  <div>
                    <b>{candidate.nome}</b>
                    <div className="sub">{candidate.curso}</div>
                  </div>
                </div>
                <span className={`match${match < 100 ? " part" : ""}`}>{match}%</span>
              </div>
              <div className="tags">
                {candidate.sk.map((skill) => (
                  <span className="tag" key={skill.n}>{skill.n} · {skill.l}/5</span>
                ))}
              </div>
              <div className="bar">
                <span>Livre</span>
                <i><b style={{ width: `${Math.max(0, Math.min(100, candidate.hl * 2.5))}%` }} /></i>
                <span>{candidate.hl} h</span>
              </div>
              <div className="sub" style={{ marginTop: 6 }}>
                {candidate.ha} h alocadas · perfil de {formatDate(candidate.dt)}
              </div>
              {allocation ? (
                <div className="alrow">
                  <button
                    className="btn p ok"
                    disabled={isSaving}
                    onClick={() => endAllocation(candidate.id)}
                    type="button"
                  >
                    Alocado: {allocation.horas_semanais} h ✓ (remover)
                  </button>
                </div>
              ) : confirmId === candidate.id ? (
                <div className="conf">
                  <div className="sub">Alocar {firstName} por {hours} h no projeto X?</div>
                  <div className="alrow">
                    <button
                      className="btn p"
                      disabled={isSaving}
                      onClick={() => confirmAllocation(candidate.id)}
                      type="button"
                    >
                      Confirmar
                    </button>
                    <button className="btn" onClick={() => setConfirmId(null)} type="button">
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="alrow">
                  <div className="step">
                    <button
                      aria-label="Menos horas"
                      onClick={() => changeAllocationHours(candidate.id, -1)}
                      type="button"
                    >
                      −
                    </button>
                    <span>{hours} h</span>
                    <button
                      aria-label="Mais horas"
                      onClick={() => changeAllocationHours(candidate.id, 1)}
                      type="button"
                    >
                      +
                    </button>
                  </div>
                  <button
                    className="btn p"
                    disabled={candidate.hl <= 0 || isSaving}
                    onClick={() => setConfirmId(candidate.id)}
                    type="button"
                  >
                    Alocar no projeto X
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </>
    );
  }

  function renderSearch() {
    const strictResults = data.candidates.flatMap((candidate) =>
      candidate.sk
        .filter((skill) => (!filters.tech || skill.n === filters.tech)
          && (!filters.lvl || skill.l >= filters.lvl)
          && (!filters.h || candidate.hl >= filters.h))
        .map((skill) => ({
          nome: candidate.nome,
          nivel: skill.l,
          horas_livres: candidate.hl,
        })),
    );
    const filled = data.allocations.length;
    const total = data.requirements.reduce((sum, requirement) => sum + requirement.v, 0);
    const placeholder = `Quem sabe ${filters.tech || "tecnologias"}${
      filters.lvl ? ` nível ${levelLabel(filters.lvl)}` : ""
    } e está livre${filters.h ? ` ${filters.h} h+` : ""} esta semana?`;

    return (
      <div className="sg">
        <div className="a-head">
          <h1>Quem você procura?</h1>
          <div className="sub" style={{ marginTop: 6 }}>
            Filtre talentos por habilidade, nível e horas livres.
          </div>
        </div>
        <div className="a-q">
          <input
            className="q"
            type="search"
            value={search}
            placeholder={placeholder}
            aria-label="Buscar talentos por nome ou habilidade"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="a-chips">{renderFilters()}</div>
        <div className="a-rule">
          <div className="sub">
            Match = filtros atendidos ÷ filtros ativos. Ordem: maior match, menor taxa de ocupação,
            maior nível e perfil mais recente.
          </div>
          <div className="sub" style={{ marginTop: 6 }}>
            Projeto X pede: {data.requirements.map((requirement) =>
              `${requirement.v} vaga${requirement.v > 1 ? "s" : ""} de ${requirement.hn} `
              + `(${requirement.nn}+, ${requirement.h} h/sem)`,
            ).join("; ")}.
          </div>
          <details className="sql" style={{ marginTop: 10 }}>
            <summary>Ver SQL de referência ({strictResults.length} resultado{strictResults.length === 1 ? "" : "s"})</summary>
            <pre>{strictSql(filters)};</pre>
          </details>
        </div>
        <div className="a-res">{renderResults()}</div>
        <div className="a-occb">
          <button className="btn" onClick={() => setShowOccupancy(!showOccupancy)} type="button">
            {showOccupancy ? "Ocultar" : "Ver"} ocupação da equipe ({filled}) →
          </button>
        </div>
        <div className="a-occp">
          {showOccupancy && (
            <div className="card">
              <div className="between">
                <b style={{ fontSize: 15 }}>Ocupação da equipe</b>
                <span className="sub">Vagas preenchidas no projeto X: {filled} de {total}</span>
              </div>
              {data.occupancy.map((member) => {
                const ratio = member.horas_alocadas / member.carga_horaria_semanal;
                return (
                  <div style={{ marginTop: 14 }} key={member.aluno_id}>
                    <div className="between" style={{ fontSize: 14 }}>
                      <span>{member.nome}</span>
                      <span className="sub">
                        {member.horas_alocadas} de {member.carga_horaria_semanal} h · {member.horas_livres} h livres
                      </span>
                    </div>
                    <div className="bar" style={{ marginTop: 6 }}>
                      <i>
                        <b
                          className={ratio >= 0.9 ? "w" : ""}
                          style={{ width: `${Math.min(100, ratio * 100)}%` }}
                        />
                      </i>
                      <span>{String(member.taxa_ocupacao_pct).replace(".", ",")}%</span>
                    </div>
                    {ratio >= 0.9 && <div className="warn">Atenção: perto do limite de horas</div>}
                  </div>
                );
              })}
              <div className="sub" style={{ marginTop: 14 }}>
                Fonte: SELECT * FROM vw_ocupacao_aluno;
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <nav className="nav" aria-label="Navegação principal">
        <span className="brand">LEDS</span>
        <button className="on" aria-current="page" type="button">
          {isManager ? "Busca do gestor" : "Meu perfil"}
        </button>
        <span className="usr">{session.user.email}</span>
        <button className="nav-logout" onClick={signOut} type="button">Sair</button>
      </nav>
      <main className="wrap">
        {isManager ? renderSearch() : renderProfile()}
        <details className="sql" style={{ marginTop: 16 }}>
          <summary>Operações enviadas ao Supabase ({sqlLog.length})</summary>
          <pre>{sqlLog.length ? sqlLog.join("\n") : "-- nenhuma alteração ainda"}</pre>
        </details>
      </main>
      <div id="toast" className={toast ? "on" : ""} role="status">{toast}</div>
    </>
  );
}

export default App;
