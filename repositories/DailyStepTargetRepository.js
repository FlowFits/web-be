const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class DailyStepTargetRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM daily_step_targets WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByClientAndDate(clientId, targetDate) {
    const [rows] = await pool.execute(
      'SELECT * FROM daily_step_targets WHERE client_id = ? AND target_date = ?',
      [clientId, targetDate]
    );
    return rows[0] || null;
  }

  async findByClientAndRange(clientId, startDate, endDate) {
    const [rows] = await pool.execute(
      `SELECT * FROM daily_step_targets
        WHERE client_id = ? AND target_date BETWEEN ? AND ?
        ORDER BY target_date ASC`,
      [clientId, startDate, endDate]
    );
    return rows;
  }

  async create({
    clientId,
    weeklyPlanId = null,
    targetDate,
    targetSteps,
    baseSteps,
    bmiValue = null,
    bmiCategory = null,
    context = null,
    source = 'RULE',
    policyVersion = 'v1',
    reason = null,
  }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO daily_step_targets
        (id, client_id, weekly_plan_id, target_date, target_steps, base_steps,
         bmi_value, bmi_category, context, source, policy_version, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        clientId,
        weeklyPlanId,
        targetDate,
        targetSteps,
        baseSteps,
        bmiValue,
        bmiCategory,
        context ? JSON.stringify(context) : null,
        source,
        policyVersion,
        reason,
      ]
    );
    return this.findById(id);
  }

  async update(id, {
    targetSteps,
    baseSteps,
    bmiValue,
    bmiCategory,
    context,
    source,
    policyVersion,
    reason,
    weeklyPlanId,
  }) {
    const fields = [];
    const values = [];

    if (targetSteps !== undefined) { fields.push('target_steps = ?'); values.push(targetSteps); }
    if (baseSteps !== undefined) { fields.push('base_steps = ?'); values.push(baseSteps); }
    if (bmiValue !== undefined) { fields.push('bmi_value = ?'); values.push(bmiValue); }
    if (bmiCategory !== undefined) { fields.push('bmi_category = ?'); values.push(bmiCategory); }
    if (context !== undefined) { fields.push('context = ?'); values.push(JSON.stringify(context)); }
    if (source !== undefined) { fields.push('source = ?'); values.push(source); }
    if (policyVersion !== undefined) { fields.push('policy_version = ?'); values.push(policyVersion); }
    if (reason !== undefined) { fields.push('reason = ?'); values.push(reason); }
    if (weeklyPlanId !== undefined) { fields.push('weekly_plan_id = ?'); values.push(weeklyPlanId); }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE daily_step_targets SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async upsertRuleTarget(data) {
    const existing = await this.findByClientAndDate(data.clientId, data.targetDate);
    if (existing) {
      // Target yang sudah lewat tidak boleh diubah.
      if (existing.source === 'TRAINER_OVERRIDE') return existing;
      return this.update(existing.id, data);
    }
    return this.create(data);
  }
}

module.exports = new DailyStepTargetRepository();
