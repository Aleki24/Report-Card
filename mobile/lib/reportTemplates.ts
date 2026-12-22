import { DEFAULT_TEMPLATE, REPORT_TEMPLATES as catalogue, type ReportTemplateId } from '@shared/pdf/templateMeta';
export { DEFAULT_TEMPLATE, type ReportTemplateId };
export const REPORT_TEMPLATES = catalogue.map(({ id, name, description }) => ({
    value: id,
    label: name,
    hint: description,
}));

/** The API treats a missing template as the default, so only send others. */
export function templateParam(template: ReportTemplateId): ReportTemplateId | null {
    return template === DEFAULT_TEMPLATE ? null : template;
}
