-- Cadastro único de veículos (fin_veiculo) completado pelos CRLVs de _temp_claude/VEÍCULOS — 01/12/2026
-- Só dados (sem mudança de estrutura). Rode ANTES de subir o telemetria_01.php novo:
-- o painel e a etapa do atendimento passam a ler a frota daqui.
-- ano = ano modelo do CRLV. Flex = ÁLCOOL/GASOLINA no documento.

UPDATE fin_veiculo SET marca='Toyota',        placa='SKT5G28', renavam='01433168607', ano=2025, uso='FUNERARIO',  combustivel='diesel', rastreador=1, km_litro_ref=9.0  WHERE id=1  AND placa LIKE 'SKT%';
UPDATE fin_veiculo SET marca='Toyota',        placa='QTV4I21', renavam='01215600671', ano=2020, uso='FUNERARIO',  combustivel='diesel', rastreador=1, km_litro_ref=10.6 WHERE id=9  AND placa LIKE 'QTV%';
UPDATE fin_veiculo SET marca='Volkswagen',    placa='ONQ6794', renavam='01009412083', ano=2015, uso='FUNERARIO',  combustivel='flex',   rastreador=1, km_litro_ref=10.5 WHERE id=3  AND placa LIKE 'ONQ%';
UPDATE fin_veiculo SET marca='Volkswagen',    placa='RCQ5B26', renavam='01232809524', ano=2021, uso='FUNERARIO',  combustivel='flex',   rastreador=1, km_litro_ref=8.0  WHERE id=4  AND placa LIKE 'RCQ%';
UPDATE fin_veiculo SET marca='Fiat',          placa='RDR8G25', renavam='01290793902', ano=2022, uso='FUNERARIO',  combustivel='flex',   rastreador=1, km_litro_ref=11.0 WHERE id=10 AND placa LIKE 'RDR%';
UPDATE fin_veiculo SET marca='Chevrolet',     placa='PRY7H63', renavam='01154031249', ano=2019, uso='FUNERARIO',  combustivel='diesel', rastreador=1, km_litro_ref=9.0  WHERE id=2  AND placa LIKE 'PRY%';
UPDATE fin_veiculo SET marca='Fiat',          placa='PLV6H34', renavam='01202954208', ano=2019, uso='FUNERARIO',  combustivel='diesel', rastreador=1, km_litro_ref=8.0  WHERE id=7  AND placa LIKE 'PLV%';
UPDATE fin_veiculo SET marca='Fiat',          placa='PLL6E98', renavam='01178275920', ano=2019, uso='FUNERARIO',  combustivel='diesel', rastreador=1, km_litro_ref=8.0  WHERE id=6  AND placa LIKE 'PLL%';
UPDATE fin_veiculo SET marca='Fiat',          placa='OZP9875', renavam='01023839510', ano=2015, uso='AMBULANCIA', combustivel='flex',   rastreador=1, km_litro_ref=9.0  WHERE id=5  AND placa LIKE 'OZP%';
UPDATE fin_veiculo SET marca='Mercedes-Benz', placa='RDG9I70', renavam='01266647870', ano=2022, uso='AMBULANCIA', combustivel='diesel', rastreador=1, km_litro_ref=8.0  WHERE id=8  AND placa LIKE 'RDG%';
UPDATE fin_veiculo SET marca='Chevrolet',     placa='TGZ9D91', renavam='01449802106', ano=2025, uso='APOIO',      combustivel='flex',   rastreador=1, km_litro_ref=8.5  WHERE id=11 AND placa LIKE 'TGZ%';

-- Diretoria, sem rastreador (não lançam km no abastecimento)
INSERT INTO fin_veiculo (marca, modelo, ano, placa, renavam, uso, ativo, combustivel, rastreador, km_litro_ref)
SELECT 'Volkswagen', 'Saveiro', 2024, 'SJP9D14', '01372341592', 'DIRETORIA', 1, 'flex', 0, NULL
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM fin_veiculo WHERE placa = 'SJP9D14');

INSERT INTO fin_veiculo (marca, modelo, ano, placa, renavam, uso, ativo, combustivel, rastreador, km_litro_ref)
SELECT 'Ford', 'Ranger', 2024, 'SKB6F28', NULL, 'DIRETORIA', 1, NULL, 0, NULL
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM fin_veiculo WHERE placa = 'SKB6F28');

-- Conferência
SELECT id, marca, modelo, ano, placa, renavam, uso, combustivel, rastreador, km_litro_ref FROM fin_veiculo ORDER BY uso, modelo, placa;
