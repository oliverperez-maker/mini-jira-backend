import { Router } from "express";
import { authenticate } from "../middlewares/authenticate.js";
import { validate } from "../middlewares/validate.js";
import {
  createProjectValidator,
  updateProjectValidator,
  projectIdValidator,
} from "../validators/projects.validator.js";
import {
  listProjects,
  getProject,
  createProject,
  updateProject,
  archiveProject,
} from "../controllers/projects.controller.js";

const router = Router();

router.get("/", authenticate, listProjects);
router.get("/:id", authenticate, projectIdValidator, validate, getProject);
router.post("/", authenticate, createProjectValidator, validate, createProject);
router.patch("/:id", authenticate, updateProjectValidator, validate, updateProject);
router.delete("/:id", authenticate, projectIdValidator, validate, archiveProject);

export { router as projectsRouter };
