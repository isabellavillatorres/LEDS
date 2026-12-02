import React, { useEffect, useMemo, useRef, useState } from "react";
import initSqlJs from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import {
  createDatabase,
  DATABASE_KEY,
  encodeDatabase,
  query,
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
      screen: saved.scr === "b" ? "b" : "p",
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

function getData(database) {
  const me = query(database, "SELECT * FROM aluno WHERE id = 1")[0];
  const mine = query(
    database,
    `SELECT h.id, h.nome, h.categoria, ah.nivel
     FROM aluno_habilidade ah
     JOIN habilidade h ON h.id = ah.habilidade_id
     WHERE ah.aluno_id = 1 ORDER BY h.id`,
  );
  const occupancy = query(database, "SELECT * FROM vw_ocupacao_aluno");
  const skills = query(
    database,
    `SELECT ah.aluno_id id, h.nome n, ah.nivel l
     FROM aluno_habilidade ah
     JOIN habilidade h ON h.id = ah.habilidade_id
     ORDER BY ah.aluno_id, h.id`,
  );
  const allocations = query(
    database,
    "SELECT * FROM alocacao WHERE projeto_id = 1 AND ativa = 1",
  );
  const requirements = query(
    database,
    `SELECT r.quantidade_vagas v, r.horas_semanais h, h.nome hn, n.nome nn
     FROM projeto_requisito r
     JOIN habilidade h ON h.id = r.habilidade_id
     JOIN nivel_proficiencia n ON n.nivel = r.nivel_minimo
     WHERE r.projeto_id = 1 ORDER BY r.id`,
  );
  const candidates = query(
    database,
    `SELECT a.id, a.nome, a.curso, a.data_atualizacao_perfil dt,
       o.carga_horaria_semanal carga, o.horas_alocadas ha,
       o.horas_livres hl, o.taxa_ocupacao_pct taxa
     FROM aluno a
     JOIN vw_ocupacao_aluno o ON o.aluno_id = a.id`,
  ).map((candidate) => ({
    ...candidate,
    sk: skills.filter((skill) => skill.id === candidate.id),
  }));

  return { me, mine, occupancy, allocations, requirements, candidates };
}

function strictSql(filters) {
  const conditions = [];
  if (filters.lvl) conditions.push(`ah.nivel >= ${filters.lvl}`);
  if (filters.h) conditions.push(`o.horas_livres >= ${filters.h}`);

  return `SELECT a.nome, ah.nivel, o.horas_livres
FROM aluno a
JOIN aluno_habilidade ah ON ah.aluno_id = a.id
JOIN habilidade h ON h.id = ah.habilidade_id${
    filters.tech ? ` AND h.nome = '${filters.tech.replace(/'/g, "''")}'` : ""
  }
JOIN vw_ocupacao_aluno o ON o.aluno_id = a.id${
    conditions.length ? `\nWHERE ${conditions.join("\n AND ")}` : ""
  }
ORDER BY o.taxa_ocupacao_pct ASC,
ah.nivel DESC,
a.data_atualizacao_perfil DESC`;
}

function App() {
  const [savedUi] = useState(readSavedUi);
  const [database, setDatabase] = useState(null);
  const [initializationError, setInitializationError] = useState("");
  const [screen, setScreen] = useState(savedUi.screen || "p");
  const [filters, setFilters] = useState(savedUi.filters || DEFAULT_FILTERS);
  const [showOccupancy, setShowOccupancy] = useState(savedUi.occupancy || false);
  const [openFilter, setOpenFilter] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [search, setSearch] = useState("");
  const [selectedHours, setSelectedHours] = useState({});
  const [sqlLog, setSqlLog] = useState([]);
  const [toast, setToast] = useState("");
  const [revision, setRevision] = useState(0);
  const [capacityDraft, setCapacityDraft] = useState(12);
  const databaseRef = useRef(null);
  const sqlModuleRef = useRef(null);
  const toastTimer = useRef(null);

  const data = useMemo(
    () => database ? getData(database) : null,
    [database, revision],
  );

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      try {
        const SQL = await initSqlJs({ locateFile: () => sqlWasmUrl });
        const savedDatabase = localStorage.getItem(DATABASE_KEY);
        const nextDatabase = createDatabase(SQL, savedDatabase);
        if (!savedDatabase) {
          localStorage.setItem(DATABASE_KEY, encodeDatabase(nextDatabase));
        }
        if (cancelled) {
          nextDatabase.close();
          return;
        }
        sqlModuleRef.current = SQL;
        databaseRef.current = nextDatabase;
        setDatabase(nextDatabase);
      } catch (error) {
        if (!cancelled) {
          console.error("Não foi possível iniciar o banco SQLite.", error);
          setInitializationError(error.message || String(error));
        }
      }
    }

    initialize();
    return () => {
      cancelled = true;
      clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    if (data?.me) setCapacityDraft(data.me.carga_horaria_semanal);
  }, [data?.me?.carga_horaria_semanal]);

  useEffect(() => {
    if (!database) return;
    try {
      localStorage.setItem(
        UI_KEY,
        JSON.stringify({ F: filters, scr: screen, oc: showOccupancy }),
      );
    } catch (error) {
      console.error("Não foi possível salvar as preferências.", error);
      showToast("Não foi possível salvar as preferências neste navegador.");
    }
  }, [database, filters, screen, showOccupancy]);

  function showToast(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1800);
  }

  function execute(sql, parameters = []) {
    try {
      const currentDatabase = databaseRef.current;
      currentDatabase.run(sql, parameters);
      let parameterIndex = 0;
      const escapedSql = sql
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\?/g, () => {
          const value = parameters[parameterIndex++];
          return typeof value === "string" ? `'${value.replace(/'/g, "''")}'` : value;
        });
      setSqlLog((current) => [...current.slice(-7), `${escapedSql};`]);
      setRevision((current) => current + 1);
    } catch (error) {
      console.error("Não foi possível executar a alteração no SQLite.", error);
      showToast(`Não foi possível aplicar a alteração: ${error.message}`);
      return false;
    }

    try {
      localStorage.setItem(DATABASE_KEY, encodeDatabase(databaseRef.current));
    } catch (error) {
      console.error("Não foi possível persistir o banco SQLite.", error);
      showToast("Alteração aplicada, mas não foi possível salvá-la neste navegador.");
      return false;
    }
    return true;
  }

  function levelName(level) {
    const levels = query(databaseRef.current, "SELECT * FROM nivel_proficiencia ORDER BY nivel");
    return levels[level - 1].nome;
  }

  function levelLabel(level) {
    const name = levelName(level);
    return level === 5 ? name : `${name}+`;
  }

  function addSkill(id) {
    if (execute(
      "INSERT INTO aluno_habilidade (aluno_id, habilidade_id, nivel) VALUES (1, ?, 1)",
      [id],
    )) showToast("Habilidade adicionada (nível 1)");
  }

  function removeSkill(id) {
    if (execute(
      "DELETE FROM aluno_habilidade WHERE aluno_id = 1 AND habilidade_id = ?",
      [id],
    )) showToast("Habilidade removida");
  }

  function saveProfile() {
    if (execute(
      "UPDATE aluno SET data_atualizacao_perfil = ? WHERE id = 1",
      [today()],
    )) showToast("Perfil salvo");
  }

  function changeFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
    setOpenFilter(null);
    setConfirmId(null);
  }

  function setFilterLevel(skillId, level) {
    execute(
      "UPDATE aluno_habilidade SET nivel = ? WHERE aluno_id = 1 AND habilidade_id = ?",
      [level, skillId],
    );
  }

  function changeCapacity() {
    if (capacityDraft === data.me.carga_horaria_semanal) return;
    if (capacityDraft < data.occupancy.find((entry) => entry.aluno_id === 1).horas_alocadas) {
      showToast("A carga horária não pode ser menor que as horas já alocadas.");
      setCapacityDraft(data.me.carga_horaria_semanal);
      return;
    }
    execute(
      "UPDATE aluno SET carga_horaria_semanal = ? WHERE id = 1",
      [capacityDraft],
    );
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

  function confirmAllocation(id) {
    const candidate = data.candidates.find((entry) => entry.id === id);
    const hours = hoursFor(candidate);
    const nextId = query(
      databaseRef.current,
      "SELECT COALESCE(MAX(id), 0) + 1 AS n FROM alocacao",
    )[0].n;
    if (execute(
      `INSERT INTO alocacao
       (id, aluno_id, projeto_id, horas_semanais, data_inicio, data_fim, ativa)
       VALUES (?, ?, 1, ?, ?, NULL, 1)`,
      [nextId, id, hours, today()],
    )) {
      setConfirmId(null);
      showToast(`${candidate.nome.split(" ")[0]} alocado(a): ${hours} h`);
    }
  }

  function endAllocation(id) {
    if (execute(
      `UPDATE alocacao SET ativa = 0, data_fim = ?
       WHERE aluno_id = ? AND projeto_id = 1 AND ativa = 1`,
      [today(), id],
    )) showToast("Alocação encerrada");
  }

  function resetDatabase() {
    try {
      localStorage.removeItem(DATABASE_KEY);
      localStorage.removeItem(UI_KEY);
      window.location.reload();
    } catch (error) {
      console.error("Não foi possível limpar os dados salvos.", error);
      showToast("Não foi possível limpar os dados salvos neste navegador.");
    }
  }

  if (initializationError) {
    return (
      <main className="wrap">
        <div className="card">
          <b>Não foi possível iniciar o SQLite (sql.js).</b>
          <div className="sub" style={{ marginTop: 6 }}>{initializationError}</div>
          <button className="rst" onClick={resetDatabase} type="button">
            Limpar dados salvos e recarregar
          </button>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="wrap">
        <div className="card sub">Carregando banco de dados SQLite…</div>
      </main>
    );
  }

  const levels = query(databaseRef.current, "SELECT * FROM nivel_proficiencia ORDER BY nivel");
  const skills = query(databaseRef.current, "SELECT * FROM habilidade ORDER BY id");
  const availableSkills = skills.filter((skill) => !data.mine.some((item) => item.id === skill.id));
  const currentOccupancy = data.occupancy.find((entry) => entry.aluno_id === 1);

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
          <button className="btn" onClick={saveProfile} type="button">Salvar perfil</button>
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
                    <button className="btn p" onClick={() => confirmAllocation(candidate.id)} type="button">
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
                    disabled={candidate.hl <= 0}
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
    const strictResults = query(databaseRef.current, strictSql(filters));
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
            <summary>Ver consulta SQL ({strictResults.length} linha{strictResults.length === 1 ? "" : "s"})</summary>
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

  function restoreInitialData() {
    try {
      const SQL = sqlModuleRef.current;
      const freshDatabase = createDatabase(SQL);
      databaseRef.current.close();
      databaseRef.current = freshDatabase;
      localStorage.setItem(DATABASE_KEY, encodeDatabase(freshDatabase));
      setDatabase(freshDatabase);
      setFilters(DEFAULT_FILTERS);
      setSearch("");
      setOpenFilter(null);
      setConfirmId(null);
      setSelectedHours({});
      setSqlLog([]);
      showToast("Dados iniciais restaurados");
    } catch (error) {
      console.error("Não foi possível restaurar os dados iniciais.", error);
      showToast(`Não foi possível restaurar os dados: ${error.message}`);
    }
  }

  return (
    <>
      <nav className="nav" aria-label="Navegação principal">
        <span className="brand">LEDS</span>
        <button
          className={screen === "p" ? "on" : ""}
          aria-current={screen === "p" ? "page" : undefined}
          onClick={() => {
            setScreen("p");
            setOpenFilter(null);
            setConfirmId(null);
            window.scrollTo(0, 0);
          }}
          type="button"
        >
          Perfil do talento
        </button>
        <button
          className={screen === "b" ? "on" : ""}
          aria-current={screen === "b" ? "page" : undefined}
          onClick={() => {
            setScreen("b");
            setOpenFilter(null);
            setConfirmId(null);
            window.scrollTo(0, 0);
          }}
          type="button"
        >
          Busca do gestor
        </button>
        <span className="usr">Heitor Santos</span>
      </nav>
      <main className="wrap">
        {screen === "p" ? renderProfile() : renderSearch()}
        <details className="sql" style={{ marginTop: 16 }}>
          <summary>Registro SQL executado ({sqlLog.length})</summary>
          <pre>{sqlLog.length ? sqlLog.join("\n") : "-- nenhuma alteração ainda"}</pre>
        </details>
        <button className="rst" onClick={restoreInitialData} type="button">
          Restaurar dados iniciais do SQL
        </button>
      </main>
      <div id="toast" className={toast ? "on" : ""} role="status">{toast}</div>
    </>
  );
}

export default App;
