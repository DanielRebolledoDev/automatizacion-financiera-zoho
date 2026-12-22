-- CreateTable
CREATE TABLE `debt_queries` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `day_chile` DATE NOT NULL,
    `rut_tag` CHAR(64) NOT NULL,
    `outcome` ENUM('WITH_DEBT', 'NO_DEBT', 'NOT_FOUND', 'ERROR') NOT NULL,

    INDEX `debt_queries_day_tag_outcome_idx`(`day_chile`, `rut_tag`, `outcome`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
