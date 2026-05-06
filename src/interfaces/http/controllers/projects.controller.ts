import type { Request, Response, NextFunction } from "express";
import { ListProjectsUseCase } from "../../../application/use-cases/projects/list-projects.use-case.js";
import { GetProjectUseCase } from "../../../application/use-cases/projects/get-project.use-case.js";
import { CreateProjectUseCase } from "../../../application/use-cases/projects/create-project.use-case.js";
import { UpdateProjectUseCase } from "../../../application/use-cases/projects/update-project.use-case.js";
import { ArchiveProjectUseCase } from "../../../application/use-cases/projects/archive-project.use-case.js";
import { DrizzleProjectRepository } from "../../../infrastructure/repositories/drizzle-project.repository.js";

const projectRepo = new DrizzleProjectRepository();

export async function listProjects(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const archived = req.query.archived === "true";
    const useCase = new ListProjectsUseCase(projectRepo);
    const result = await useCase.execute(archived);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getProject(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const useCase = new GetProjectUseCase(projectRepo);
    const result = await useCase.execute(req.params.id);

    if (!result) {
      res.status(404).json({
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
      return;
    }

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function createProject(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user?.sub) {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
      return;
    }

    const useCase = new CreateProjectUseCase(projectRepo);
    const result = await useCase.execute({
      name: req.body.name,
      description: req.body.description ?? null,
      ownerId: user.sub,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function updateProject(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const useCase = new UpdateProjectUseCase(projectRepo);
    const result = await useCase.execute(req.params.id, {
      name: req.body.name,
      description: req.body.description,
    });

    if (!result) {
      res.status(404).json({
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
      return;
    }

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function archiveProject(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const useCase = new ArchiveProjectUseCase(projectRepo);
    const archived = await useCase.execute(req.params.id);

    if (!archived) {
      res.status(404).json({
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
      return;
    }

    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
