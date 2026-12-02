INSERT INTO cells (id, external_id, name, leader_name, search_text, dedupe_key, active, created_at, updated_at) VALUES
 ('cell_teste_1','C001','Célula Esperança','Líder Exemplo Um','celula esperanca lider exemplo um','id:C001',1,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
 ('cell_teste_2','C002','Célula Vida Nova','Líder Exemplo Dois','celula vida nova lider exemplo dois','id:C002',1,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
 ('cell_teste_3','C003','Célula Encerrada','Líder Exemplo Três','celula encerrada lider exemplo tres','id:C003',0,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
INSERT INTO synchronization_logs (id, trigger, status, cells_found, started_at, finished_at) VALUES ('sync_seed','manual','success',2,'2026-01-01T00:00:00Z','2026-01-01T00:00:01Z');
INSERT INTO settings (key, value, updated_at) VALUES ('form_open','true','2026-01-01T00:00:00Z');
INSERT INTO users (id,email,name,role_id,active,can_read_justifications,can_export_sensitive,created_at,updated_at) VALUES
 ('u_analise','analise@teste.local','Analista Teste','analise',1,0,0,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
 ('u_org','org@teste.local','Organização Teste','organizacao',1,0,0,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
 ('u_view','view@teste.local','Visualizador Teste','visualizador',1,0,0,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z'),
 ('u_inativo','inativo@teste.local','Inativo','analise',0,0,0,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
