import { body, param } from "express-validator";

export const createProjectValidator = [
  body("name")
    .exists({ checkFalsy: true })
    .withMessage("name is required")
    .isString()
    .withMessage("name must be a string")
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage("name must be between 1 and 100 characters"),

  body("description")
    .optional({ nullable: true })
    .isString()
    .withMessage("description must be a string"),
];

export const updateProjectValidator = [
  param("id").isUUID().withMessage("id must be a valid UUID"),

  body("name")
    .optional()
    .isString()
    .withMessage("name must be a string")
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage("name must be between 1 and 100 characters"),

  body("description")
    .optional({ nullable: true })
    .isString()
    .withMessage("description must be a string"),
];

export const projectIdValidator = [
  param("id").isUUID().withMessage("id must be a valid UUID"),
];
