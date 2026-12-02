PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS aluno (
  id INT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  curso VARCHAR(100),
  carga_horaria_semanal INT NOT NULL CHECK (carga_horaria_semanal > 0),
  ativo INT NOT NULL CHECK (ativo IN (0, 1)),
  data_atualizacao_perfil DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS nivel_proficiencia (
  nivel INT PRIMARY KEY CHECK (nivel BETWEEN 1 AND 5),
  nome VARCHAR(30) NOT NULL,
  descricao VARCHAR(200) NOT NULL
);

CREATE TABLE IF NOT EXISTS habilidade (
  id INT PRIMARY KEY,
  nome VARCHAR(60) NOT NULL UNIQUE,
  categoria VARCHAR(30) NOT NULL
    CHECK (categoria IN ('Desenvolvimento', 'Design', 'Dados', 'Ferramentas', 'Soft Skill'))
);

CREATE TABLE IF NOT EXISTS aluno_habilidade (
  aluno_id INT NOT NULL,
  habilidade_id INT NOT NULL,
  nivel INT NOT NULL,
  PRIMARY KEY (aluno_id, habilidade_id),
  FOREIGN KEY (aluno_id) REFERENCES aluno(id),
  FOREIGN KEY (habilidade_id) REFERENCES habilidade(id),
  FOREIGN KEY (nivel) REFERENCES nivel_proficiencia(nivel)
);

CREATE TABLE IF NOT EXISTS projeto (
  id INT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  descricao VARCHAR(500),
  status VARCHAR(20) NOT NULL
    CHECK (status IN ('Planejado', 'Ativo', 'Concluido', 'Cancelado')),
  data_inicio DATE,
  data_fim DATE
);

CREATE TABLE IF NOT EXISTS projeto_requisito (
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

CREATE TABLE IF NOT EXISTS alocacao (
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

CREATE VIEW IF NOT EXISTS vw_ocupacao_aluno AS
SELECT
  a.id AS aluno_id,
  a.nome,
  a.carga_horaria_semanal,
  COALESCE(SUM(al.horas_semanais), 0) AS horas_alocadas,
  a.carga_horaria_semanal - COALESCE(SUM(al.horas_semanais), 0) AS horas_livres,
  ROUND(
    100.0 * COALESCE(SUM(al.horas_semanais), 0) / a.carga_horaria_semanal,
    1
  ) AS taxa_ocupacao_pct
FROM aluno a
LEFT JOIN alocacao al ON al.aluno_id = a.id AND al.ativa = 1
WHERE a.ativo = 1
GROUP BY a.id, a.nome, a.carga_horaria_semanal;
