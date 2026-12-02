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

export async function loadAppData() {
  const client = getClient();
  const results = await Promise.all([
    client.from("aluno").select("*").order("id"),
    client.from("nivel_proficiencia").select("*").order("nivel"),
    client.from("habilidade").select("*").order("id"),
    client.from("aluno_habilidade").select("*").order("aluno_id"),
    client.from("projeto_requisito").select("*").eq("projeto_id", 1).order("id"),
    client.from("alocacao").select("*").eq("projeto_id", 1).eq("ativa", true),
    client.from("vw_ocupacao_aluno").select("*").order("aluno_id"),
  ]);
  const [
    students,
    levels,
    skills,
    studentSkills,
    rawRequirements,
    allocations,
    rawOccupancy,
  ] = results.map((result, index) => unwrap(result, [
    "alunos",
    "níveis de proficiência",
    "habilidades",
    "habilidades dos alunos",
    "requisitos do projeto",
    "alocações",
    "ocupação da equipe",
  ][index]));

  const me = students.find((student) => student.id === 1);
  if (!me) {
    throw new Error("O aluno de demonstração não foi encontrado. Execute esquema.sql no Supabase.");
  }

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

  return {
    me,
    mine: skillsByStudent.get(me.id) || [],
    occupancy,
    allocations,
    requirements,
    candidates,
    levels,
    skills,
  };
}
