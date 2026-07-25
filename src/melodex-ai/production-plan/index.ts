/**
 * Melodex AI — ProductionPlan
 *
 * Planner-agnostic musical contract for Project Foundation Model inference.
 * Planners (Gemini, Anthropic, deterministic, …) emit ProductionPlan.
 * PFM consumes only ProductionPlan — never planner-specific types.
 *
 * @packageDocumentation
 */

export {
  PRODUCTION_PLAN_SCHEMA_VERSION,
  type ProductionPlanSchemaVersion,
} from './schema';

export * from './types';
export * from './runtime';
