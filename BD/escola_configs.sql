-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Tempo de geração: 06/07/2026 às 21:12
-- Versão do servidor: 10.4.32-MariaDB
-- Versão do PHP: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Banco de dados: `chatbot_central`
--

-- --------------------------------------------------------

--
-- Estrutura para tabela `franquias`
--

CREATE TABLE IF NOT EXISTS `franquias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nome` varchar(150) DEFAULT NULL,
  `dia_vencimento` int(11) DEFAULT NULL,
  `escola_principal_id` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_franquias_escola_principal` (`escola_principal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `escola_configs`
--

CREATE TABLE IF NOT EXISTS `escola_configs` (
  `id_atendimento` int(11) NOT NULL,
  `hash` varchar(64) NOT NULL,
  `cnpj` varchar(20) NOT NULL,
  `nome_fantasia` varchar(150) NOT NULL,
  `status` varchar(20) DEFAULT 'ativo',
  `franquia_id` int(11) DEFAULT NULL,
  `api_token` varchar(255) DEFAULT NULL,
  `portal_aluno_link` varchar(255) DEFAULT 'https://portal.dksoft.com.br/',
  `cadastro_interessados_link` varchar(255) DEFAULT '',
  `validador_certificado_link` varchar(255) DEFAULT '',
  `theme` varchar(50) DEFAULT 'indigo',
  `emoji` varchar(50) DEFAULT '🤖',
  `show_financeiro` tinyint(1) DEFAULT 1,
  `show_horarios` tinyint(1) DEFAULT 1,
  `show_boletim` tinyint(1) DEFAULT 1,
  `show_plataforma` tinyint(1) DEFAULT 1,
  `show_conteudo` tinyint(1) DEFAULT 1,
  `show_validador` tinyint(1) DEFAULT 1,
  `show_interessados` tinyint(1) DEFAULT 1,
  `show_todas_parcelas` tinyint(1) DEFAULT 1,
  `atendimento_numero` varchar(50) DEFAULT '',
  `widget_position` varchar(20) DEFAULT 'right',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `widget_text` varchar(20) DEFAULT 'Posso ajudar?',
  PRIMARY KEY (`id_atendimento`),
  UNIQUE KEY `hash` (`hash`),
  KEY `fk_escola_configs_franquia` (`franquia_id`),
  CONSTRAINT `fk_escola_configs_franquia` FOREIGN KEY (`franquia_id`) REFERENCES `franquias` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `franquia_escolas`
--

CREATE TABLE IF NOT EXISTS `franquia_escolas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `franquia_id` int(11) DEFAULT NULL,
  `escola_principal_id` int(11) NOT NULL,
  `id_atendimento_vinculado` int(11) DEFAULT NULL,
  `codigo_empresa` int(11) DEFAULT NULL,
  `cnpj` varchar(20) DEFAULT NULL,
  `nome_fantasia` varchar(150) NOT NULL,
  `api_token` varchar(255) NOT NULL,
  `cadastro_interessados_link` varchar(255) DEFAULT NULL,
  `atendimento_numero` varchar(50) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_principal_token` (`escola_principal_id`,`api_token`),
  KEY `fk_fe_franquia` (`franquia_id`),
  CONSTRAINT `fk_fe_franquia` FOREIGN KEY (`franquia_id`) REFERENCES `franquias` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_fe_principal` FOREIGN KEY (`escola_principal_id`) REFERENCES `escola_configs` (`id_atendimento`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Despejando dados para a tabela `escola_configs`
--

INSERT INTO `escola_configs` (`id_atendimento`, `hash`, `cnpj`, `nome_fantasia`, `status`, `api_token`, `portal_aluno_link`, `cadastro_interessados_link`, `validador_certificado_link`, `theme`, `emoji`, `show_financeiro`, `show_horarios`, `show_boletim`, `show_plataforma`, `show_conteudo`, `show_validador`, `show_interessados`, `atendimento_numero`, `widget_position`, `created_at`, `updated_at`, `widget_text`) VALUES
(32248, 'cc79bf910c8d6c117e1ec4186ea260d9c3ead3c85deb5d7adb559a13d98295ff', '37.156.667/0001-98', 'LARISSA DKSOFT TESTE', 'ativo', NULL, 'https://portal.dksoft.com.br/', 'https://site.com/cadastro', 'https://site.com/validar', 'pink', '🎓', 1, 1, 1, 1, 1, 1, 1, '11994294119', 'right', '2026-07-06 15:10:22', '2026-07-06 18:35:26', 'Posso ajudar?'),
(34380, 'a73e2ec541aeb85540994549b4dbb4ee097fd6e5093e1d452fdc4e1dd4690775', '83.238.411/0001-47', 'LUIGI CURSOS', 'ativo', NULL, 'https://portal.dksoft.com.br/', '', '', 'indigo', '🤖', 1, 1, 1, 1, 1, 1, 1, '', 'right', '2026-07-06 15:10:22', '2026-07-06 15:10:22', 'Posso ajudar?');

--
-- Restrições para tabelas despejadas
--

ALTER TABLE `franquias`
  ADD CONSTRAINT `fk_franquias_escola_principal` FOREIGN KEY (`escola_principal_id`) REFERENCES `escola_configs` (`id_atendimento`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
