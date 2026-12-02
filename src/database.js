export const DATABASE_KEY = "leds-db-v1";
export const UI_KEY = "leds-ui-v1";

export const SCHEMA = `
DROP VIEW IF EXISTS vw_ocupacao_aluno;
DROP TABLE IF EXISTS alocacao;
DROP TABLE IF EXISTS projeto_requisito;
DROP TABLE IF EXISTS projeto;
DROP TABLE IF EXISTS aluno_habilidade;
DROP TABLE IF EXISTS habilidade;
DROP TABLE IF EXISTS nivel_proficiencia;
DROP TABLE IF EXISTS aluno;

CREATE TABLE aluno (
  id INT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  curso VARCHAR(100),
  carga_horaria_semanal INT NOT NULL CHECK (carga_horaria_semanal > 0),
  ativo INT NOT NULL CHECK (ativo IN (0, 1)),
  data_atualizacao_perfil DATE NOT NULL
);
CREATE TABLE nivel_proficiencia (
  nivel INT PRIMARY KEY CHECK (nivel BETWEEN 1 AND 5),
  nome VARCHAR(30) NOT NULL,
  descricao VARCHAR(200) NOT NULL
);
CREATE TABLE habilidade (
  id INT PRIMARY KEY,
  nome VARCHAR(60) NOT NULL UNIQUE,
  categoria VARCHAR(30) NOT NULL
    CHECK (categoria IN ('Desenvolvimento', 'Design', 'Dados', 'Ferramentas', 'Soft Skill'))
);
CREATE TABLE aluno_habilidade (
  aluno_id INT NOT NULL,
  habilidade_id INT NOT NULL,
  nivel INT NOT NULL,
  PRIMARY KEY (aluno_id, habilidade_id),
  FOREIGN KEY (aluno_id) REFERENCES aluno(id),
  FOREIGN KEY (habilidade_id) REFERENCES habilidade(id),
  FOREIGN KEY (nivel) REFERENCES nivel_proficiencia(nivel)
);
CREATE TABLE projeto (
  id INT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  descricao VARCHAR(500),
  status VARCHAR(20) NOT NULL CHECK (status IN ('Planejado', 'Ativo', 'Concluido', 'Cancelado')),
  data_inicio DATE,
  data_fim DATE
);
CREATE TABLE projeto_requisito (
  id INT PRIMARY KEY,
  projeto_id INT NOT NULL,
  habilidade_id INT NOT NULL,
  nivel_minimo INT NOT NULL,
  quantidade_vagas INT NOT NULL CHECK (quantidade_vagas > 0),
  horas_semanais INT NOT NULL CHECK (horas_semanais > 0),
  peso INT NOT NULL CHECK (peso > 0),
  UNIQUE (projeto_id, habilidade_id),
  FOREIGN KEY (projeto_id) REFERENCES projeto(id),
  FOREIGN KEY (habilidade_id) REFERENCES habilidade(id),
  FOREIGN KEY (nivel_minimo) REFERENCES nivel_proficiencia(nivel)
);
CREATE TABLE alocacao (
  id INT PRIMARY KEY,
  aluno_id INT NOT NULL,
  projeto_id INT NOT NULL,
  horas_semanais INT NOT NULL CHECK (horas_semanais > 0),
  data_inicio DATE NOT NULL,
  data_fim DATE,
  ativa INT NOT NULL CHECK (ativa IN (0, 1)),
  FOREIGN KEY (aluno_id) REFERENCES aluno(id),
  FOREIGN KEY (projeto_id) REFERENCES projeto(id)
);
CREATE VIEW vw_ocupacao_aluno AS
SELECT
  a.id AS aluno_id,
  a.nome,
  a.carga_horaria_semanal,
  COALESCE(SUM(al.horas_semanais), 0) AS horas_alocadas,
  a.carga_horaria_semanal - COALESCE(SUM(al.horas_semanais), 0) AS horas_livres,
  ROUND(100.0 * COALESCE(SUM(al.horas_semanais), 0) / a.carga_horaria_semanal, 1) AS taxa_ocupacao_pct
FROM aluno a
LEFT JOIN alocacao al ON al.aluno_id = a.id AND al.ativa = 1
WHERE a.ativo = 1
GROUP BY a.id, a.nome, a.carga_horaria_semanal;

INSERT INTO nivel_proficiencia VALUES
  (1, 'Aprendiz', 'Conhece pouco sobre essa habilidade.'),
  (2, 'Júnior', 'Consegue realizar tarefas simples.'),
  (3, 'Pleno', 'Consegue trabalhar com autonomia.'),
  (4, 'Sênior', 'Possui bastante domínio.'),
  (5, 'Especialista', 'Possui domínio completo e pode orientar outras pessoas.');
INSERT INTO habilidade VALUES
  (1, 'Python', 'Desenvolvimento'),
  (2, 'React', 'Desenvolvimento'),
  (3, 'JavaScript', 'Desenvolvimento'),
  (4, 'Node.js', 'Desenvolvimento'),
  (5, 'HTML/CSS', 'Desenvolvimento'),
  (6, 'SQL', 'Dados'),
  (7, 'Figma', 'Design'),
  (8, 'UI/UX', 'Design'),
  (9, 'Git/GitHub', 'Ferramentas'),
  (10, 'Liderança', 'Soft Skill');
INSERT INTO aluno VALUES
  (1, 'Heitor Santos', 'heitor.santos@exemplo.ifes.edu.br', 'Sistemas de Informação', 12, 1, '2026-10-21'),
  (2, 'Marina Souza', 'marina.souza@exemplo.ifes.edu.br', 'Sistemas de Informação', 26, 1, '2026-10-18'),
  (3, 'João Pereira', 'joao.pereira@exemplo.ifes.edu.br', 'Eng. de Computação', 32, 1, '2026-10-15'),
  (4, 'Ana Lima', 'ana.lima@exemplo.ifes.edu.br', 'Sistemas de Informação', 32, 1, '2026-10-12'),
  (5, 'Carlos Ribeiro', 'carlos.ribeiro@exemplo.ifes.edu.br', 'Análise de Sistemas', 22, 1, '2026-10-10');
INSERT INTO aluno_habilidade VALUES
  (1, 1, 4), (1, 2, 3), (1, 6, 1),
  (2, 1, 5), (2, 6, 4),
  (3, 2, 5), (3, 1, 3),
  (4, 2, 3), (4, 8, 5),
  (5, 2, 3), (5, 6, 3);
INSERT INTO projeto VALUES
  (1, 'Projeto X', 'Projeto de exemplo para testar a alocação', 'Ativo', '2026-10-21', NULL),
  (2, 'Outros projetos', 'Alocações de exemplo fora do Projeto X', 'Ativo', '2026-09-01', NULL);
INSERT INTO alocacao VALUES
  (1, 1, 1, 2, '2026-10-21', NULL, 1),
  (2, 2, 2, 20, '2026-09-01', NULL, 1),
  (3, 3, 2, 17, '2026-09-01', NULL, 1),
  (4, 4, 2, 22, '2026-09-01', NULL, 1),
  (5, 5, 2, 12, '2026-09-01', NULL, 1);
INSERT INTO projeto_requisito VALUES
  (1, 1, 1, 3, 2, 10, 2),
  (2, 1, 8, 3, 1, 10, 1);
`;

export function createDatabase(SQL, encodedData) {
  if (encodedData) {
    const binary = atob(encodedData);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new SQL.Database(bytes);
  }

  const database = new SQL.Database();
  database.run(SCHEMA);
  return database;
}

export function encodeDatabase(database) {
  const bytes = database.export();
  let binary = "";

  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }

  return btoa(binary);
}

export function query(database, sql, parameters = []) {
  const statement = database.prepare(sql);

  try {
    if (parameters.length) statement.bind(parameters);
    const rows = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}
