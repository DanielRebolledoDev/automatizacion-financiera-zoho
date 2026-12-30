-- Sin modificar el historial de consultas ni los pagos.
ALTER TABLE `debt_queries`
  ADD COLUMN `queried_at` DATETIME(3) NULL,
  ADD COLUMN `rut_lookup` CHAR(36) NULL,
  ADD COLUMN `rut_cipher` VARCHAR(160) NULL,
  ADD UNIQUE INDEX `debt_queries_rut_lookup_key` (`rut_lookup`);

CREATE TABLE `admin_rut_access` (
  `id` CHAR(36) NOT NULL,
  `admin_id` CHAR(36) NOT NULL,
  `lookup` CHAR(36) NOT NULL,
  `viewed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `admin_rut_access_actor_time_idx` (`admin_id`, `viewed_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
