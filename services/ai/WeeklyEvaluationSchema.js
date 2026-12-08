const WEEKLY_EVALUATION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['evaluation'],
  properties: {
    evaluation: {
      type: 'string',
      description:
        'Evaluasi mingguan yang ramah, 2-4 kalimat, bahasa Indonesia sederhana, maksimal 600 karakter.',
    },
  },
};

module.exports = { WEEKLY_EVALUATION_SCHEMA };
