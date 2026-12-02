import { createClient } from "@supabase/supabase-js";

export const UI_KEY = "leds-ui-v1";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const supabaseConfigured = Boolean(
  supabaseUrl
  && supabaseAnonKey
  && !supabaseUrl.includes("your-project-id")
  && !supabaseAnonKey.includes("your-supabase-anon-key"),
);

export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

function getClient() {
  if (!supabase) {
    throw new Error("Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.");
  }
  return supabase;
}

function unwrap(result, tableName) {
  if (result.error) {
    throw new Error(`Falha ao carregar ${tableName}: ${result.error.message}`);
  }
  return result.data || [];
}

function buildData(profile, students, levels, skills, studentSkills, rawAllocations, rawOccupancy, projects, rawRequirements = []) {
  const skillById = new Map(skills.map((skill) => [skill.id, skill]));
  const levelById = new Map(levels.map((level) => [level.nivel, level]));
  const skillsByStudent = new Map();

  for (const studentSkill of studentSkills) {
    const skill = skillById.get(studentSkill.habilidade_id);
    if (!skill) continue;

    const mappedSkill = {
      id: skill.id,
      nome: skill.nome,
      categoria: skill.categoria,
      nivel: studentSkill.nivel,
      n: skill.nome,
      l: studentSkill.nivel,
    };
    const currentSkills = skillsByStudent.get(studentSkill.aluno_id) || [];
    currentSkills.push(mappedSkill);
    skillsByStudent.set(studentSkill.aluno_id, currentSkills);
  }

  const occupancy = rawOccupancy.map((member) => ({
    ...member,
    carga_horaria_semanal: Number(member.carga_horaria_semanal),
    horas_alocadas: Number(member.horas_alocadas),
    horas_livres: Number(member.horas_livres),
    taxa_ocupacao_pct: Number(member.taxa_ocupacao_pct),
  }));
  const occupancyByStudent = new Map(occupancy.map((member) => [member.aluno_id, member]));
  const candidates = students
    .map((student) => {
      const currentOccupancy = occupancyByStudent.get(student.id);
      if (!currentOccupancy) return null;

      return {
        id: student.id,
        nome: student.nome,
        curso: student.curso || "",
        dt: student.data_atualizacao_perfil,
        carga: currentOccupancy.carga_horaria_semanal,
        ha: currentOccupancy.horas_alocadas,
        hl: currentOccupancy.horas_livres,
        taxa: currentOccupancy.taxa_ocupacao_pct,
        sk: skillsByStudent.get(student.id) || [],
      };
    })
    .filter(Boolean);

  const requirements = rawRequirements.map((requirement) => ({
    v: requirement.quantidade_vagas,
    h: requirement.horas_semanais,
    hn: skillById.get(requirement.habilidade_id)?.nome || "",
    nn: levelById.get(requirement.nivel_minimo)?.nome || "",
  }));
  const me = students.find((student) => student.id === profile.aluno_id) || null;

  return {
    profile,
    me,
    mine: me ? skillsByStudent.get(me.id) || [] : [],
    occupancy,
    allocations: rawAllocations,
    requirements,
    candidates,
    levels,
    skills,
    projects,
  };
}

export async function loadAppData(userId) {
  const client = getClient();
  const { data: profile, error: profileError } = await client
    .from("perfil_usuario")
    .select("*")
    .eq("user_id", userId)
    .single();

  if (profileError) {
    throw new Error(
      `Falha ao carregar seu perfil de acesso: ${profileError.message}. Execute a versão atualizada de esquema.sql no Supabase.`,
    );
  }

  if (profile.tipo_usuario === "gestor_pendente") {
    return {
      profile,
      me: null,
      mine: [],
      occupancy: [],
      allocations: [],
      requirements: [],
      candidates: [],
      levels: [],
      skills: [],
      projects: [],
    };
  }

  if (profile.tipo_usuario === "aluno" && !profile.aluno_id) {
    throw new Error("Seu perfil ainda não está vinculado a um cadastro de aluno. Peça ajuda a um gestor.");
  }

  const isManager = profile.tipo_usuario === "gestor";
  const studentQuery = client.from("aluno").select("*").order("id");
  const skillsQuery = client.from("aluno_habilidade").select("*").order("aluno_id");
  const allocationQuery = client.from("alocacao").select("*").eq("ativa", true);
  const occupancyQuery = client.from("vw_ocupacao_aluno").select("*").order("aluno_id");

  if (!isManager) {
    studentQuery.eq("id", profile.aluno_id);
    skillsQuery.eq("aluno_id", profile.aluno_id);
    allocationQuery.eq("aluno_id", profile.aluno_id);
    occupancyQuery.eq("aluno_id", profile.aluno_id);
  } else {
    allocationQuery.eq("projeto_id", 1);
  }

  const results = await Promise.all([
    studentQuery,
    client.from("nivel_proficiencia").select("*").order("nivel"),
    client.from("habilidade").select("*").order("id"),
    skillsQuery,
    allocationQuery,
    occupancyQuery,
    isManager
      ? client.from("projeto_requisito").select("*").eq("projeto_id", 1).order("id")
      : Promise.resolve({ data: [], error: null }),
    isManager
      ? client.from("projeto").select("*").order("id")
      : Promise.resolve({ data: [], error: null }),
  ]);
  const [
    students,
    levels,
    skills,
    studentSkills,
    allocations,
    occupancy,
    requirements,
    projects,
  ] = results.map((result, index) => unwrap(result, [
    "alunos",
    "níveis de proficiência",
    "habilidades",
    "habilidades dos alunos",
    "alocações",
    "ocupação da equipe",
    "requisitos do projeto",
    "projetos",
  ][index]));

  if (!isManager && !students.length) {
    throw new Error("Seu cadastro de aluno não foi encontrado. Peça ajuda a um gestor.");
  }

  let visibleProjects = projects;
  if (!isManager) {
    const projectIds = [...new Set(allocations.map((allocation) => allocation.projeto_id))];
    if (projectIds.length) {
      const result = await client.from("projeto").select("*").in("id", projectIds).order("id");
      visibleProjects = unwrap(result, "projetos alocados");
    }
  }

  return buildData(
    profile,
    students,
    levels,
    skills,
    studentSkills,
    allocations,
    occupancy,
    visibleProjects,
    requirements,
  );
}
