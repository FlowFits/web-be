const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class WeeklyReportRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM weekly_reports WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByClientAndPeriod(clientId, weekNumber, periodStart) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_reports
        WHERE client_id = ? AND week_number = ? AND period_start = ?`,
      [clientId, weekNumber, periodStart]
    );
    return rows[0] || null;
  }

  async findByClientId(clientId, limit = 12) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_reports
        WHERE client_id = ?
        ORDER BY period_start DESC LIMIT ?`,
      [clientId, limit]
    );
    return rows;
  }

  async findByPlanId(weeklyPlanId) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_reports
        WHERE weekly_plan_id = ?
        ORDER BY period_start DESC`,
      [weeklyPlanId]
    );
    return rows;
  }

  async findFinalized(limit = 100) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_reports
        WHERE is_provisional = FALSE
        ORDER BY generated_at DESC
        LIMIT ?`,
      [Number(limit)]
    );
    return rows;
  }

  async getWorkoutAggregate(weeklyPlanId, periodStart, periodEnd) {
    const [rows] = await pool.execute(
      `SELECT
          SUM(CASE
                WHEN wi.is_active = TRUE OR EXISTS (
                  SELECT 1
                    FROM daily_workout_logs dwl
                    JOIN daily_logs dl ON dwl.daily_log_id = dl.id
                   WHERE dwl.workout_item_id = wi.id
                     AND dwl.is_completed = TRUE
                     AND dl.log_date BETWEEN ? AND ?
                ) THEN 1 ELSE 0
              END) AS total,
          SUM(CASE
                WHEN EXISTS (
                  SELECT 1
                    FROM daily_workout_logs dwl
                    JOIN daily_logs dl ON dwl.daily_log_id = dl.id
                   WHERE dwl.workout_item_id = wi.id
                     AND dwl.is_completed = TRUE
                     AND dl.log_date BETWEEN ? AND ?
                ) THEN 1 ELSE 0
              END) AS completed
         FROM workout_items wi
         JOIN workout_plans wp ON wi.workout_plan_id = wp.id
        WHERE wp.weekly_plan_id = ?`,
      [periodStart, periodEnd, periodStart, periodEnd, weeklyPlanId]
    );
    return {
      total: Number(rows[0]?.total || 0),
      completed: Number(rows[0]?.completed || 0),
    };
  }

  async getMealAggregate(weeklyPlanId, periodStart, periodEnd) {
    const [rows] = await pool.execute(
      `SELECT
          SUM(CASE
                WHEN mi.is_active = TRUE OR EXISTS (
                  SELECT 1
                    FROM daily_meal_logs dml
                    JOIN daily_logs dl ON dml.daily_log_id = dl.id
                   WHERE dml.meal_item_id = mi.id
                     AND dml.is_completed = TRUE
                     AND dl.log_date BETWEEN ? AND ?
                ) THEN 1 ELSE 0
              END) AS total,
          SUM(CASE
                WHEN EXISTS (
                  SELECT 1
                    FROM daily_meal_logs dml
                    JOIN daily_logs dl ON dml.daily_log_id = dl.id
                   WHERE dml.meal_item_id = mi.id
                     AND dml.is_completed = TRUE
                     AND dl.log_date BETWEEN ? AND ?
                ) THEN 1 ELSE 0
              END) AS completed
         FROM meal_items mi
         JOIN meal_plans mp ON mi.meal_plan_id = mp.id
        WHERE mp.weekly_plan_id = ?`,
      [periodStart, periodEnd, periodStart, periodEnd, weeklyPlanId]
    );
    return {
      total: Number(rows[0]?.total || 0),
      completed: Number(rows[0]?.completed || 0),
    };
  }

  async getStepAggregate(clientId, periodStart, periodEnd) {
    const [[stepRow]] = await pool.execute(
      `SELECT COALESCE(SUM(step_count), 0) AS total_steps
         FROM daily_logs
        WHERE client_id = ? AND log_date BETWEEN ? AND ?`,
      [clientId, periodStart, periodEnd]
    );

    const [[targetRow]] = await pool.execute(
      `SELECT COALESCE(SUM(target_steps), 0) AS total_target
         FROM daily_step_targets
        WHERE client_id = ? AND target_date BETWEEN ? AND ?`,
      [clientId, periodStart, periodEnd]
    );

    return {
      totalSteps: Number(stepRow?.total_steps || 0),
      totalTarget: Number(targetRow?.total_target || 0),
    };
  }

  async getWeightRange(clientId, periodStart, periodEnd) {
    const [rows] = await pool.execute(
      `SELECT log_date, logged_weight
         FROM daily_logs
        WHERE client_id = ?
          AND log_date BETWEEN ? AND ?
          AND logged_weight IS NOT NULL
        ORDER BY log_date ASC`,
      [clientId, periodStart, periodEnd]
    );
    if (rows.length === 0) {
      return { start: null, end: null, delta: null };
    }
    const start = Number(rows[0].logged_weight);
    const end = Number(rows[rows.length - 1].logged_weight);
    return {
      start,
      end,
      delta: Math.round((end - start) * 100) / 100,
    };
  }

  async getStepDaily(clientId, periodStart, periodEnd) {
    const [rows] = await pool.execute(
      `SELECT dl.log_date, dl.step_count, dst.target_steps
         FROM daily_logs dl
         LEFT JOIN daily_step_targets dst
           ON dst.client_id = dl.client_id AND dst.target_date = dl.log_date
        WHERE dl.client_id = ? AND dl.log_date BETWEEN ? AND ?
        ORDER BY dl.log_date ASC`,
      [clientId, periodStart, periodEnd]
    );
    return rows;
  }

  async create(data) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO weekly_reports
        (id, weekly_plan_id, client_id, week_number, period_start, period_end,
         workout_total, workout_completed, workout_percentage,
         meal_total, meal_completed, meal_percentage,
         weight_start, weight_end, weight_delta,
         step_total, step_target_total, step_percentage, step_is_scored,
         compliance_score, score_weights, score_version, is_fully_compliant,
         is_provisional, report_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        data.weeklyPlanId || null,
        data.clientId,
        data.weekNumber,
        data.periodStart,
        data.periodEnd,
        data.workoutTotal,
        data.workoutCompleted,
        data.workoutPercentage,
        data.mealTotal,
        data.mealCompleted,
        data.mealPercentage,
        data.weightStart,
        data.weightEnd,
        data.weightDelta,
        data.stepTotal,
        data.stepTargetTotal,
        data.stepPercentage,
        Boolean(data.stepIsScored),
        data.complianceScore,
        data.scoreWeights ? JSON.stringify(data.scoreWeights) : null,
        data.scoreVersion || null,
        Boolean(data.isFullyCompliant),
        Boolean(data.isProvisional),
        data.reportJson ? JSON.stringify(data.reportJson) : null,
      ]
    );
    return this.findById(id);
  }

  async update(id, data) {
    const fields = [];
    const values = [];

    const mapping = {
      workoutTotal: 'workout_total',
      workoutCompleted: 'workout_completed',
      workoutPercentage: 'workout_percentage',
      mealTotal: 'meal_total',
      mealCompleted: 'meal_completed',
      mealPercentage: 'meal_percentage',
      weightStart: 'weight_start',
      weightEnd: 'weight_end',
      weightDelta: 'weight_delta',
      stepTotal: 'step_total',
      stepTargetTotal: 'step_target_total',
      stepPercentage: 'step_percentage',
      stepIsScored: 'step_is_scored',
      complianceScore: 'compliance_score',
      isFullyCompliant: 'is_fully_compliant',
      isProvisional: 'is_provisional',
    };

    for (const [key, column] of Object.entries(mapping)) {
      if (data[key] !== undefined) {
        fields.push(`${column} = ?`);
        values.push(data[key]);
      }
    }
    if (data.scoreWeights !== undefined) {
      fields.push('score_weights = ?');
      values.push(JSON.stringify(data.scoreWeights));
    }
    if (data.scoreVersion !== undefined) {
      fields.push('score_version = ?');
      values.push(data.scoreVersion);
    }
    if (data.reportJson !== undefined) {
      fields.push('report_json = ?');
      values.push(JSON.stringify(data.reportJson));
    }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE weekly_reports SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }
}

module.exports = new WeeklyReportRepository();
