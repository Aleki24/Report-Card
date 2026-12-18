import { z } from 'zod';
import { ALL_EXAM_TYPES } from './exam-types';

export const UserRole = z.enum(['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'STAFF', 'STUDENT', 'PARENT', 'PENDING']);
export type UserRole = z.infer<typeof UserRole>;

// Derived from the single source of truth for exam types (exam-types.ts), which
// the Create-Exam UI also drives — previously this hardcoded 5 codes while the
// UI offered 15, so validating an exam here would have rejected most real ones.
export const ExamType = z.enum(ALL_EXAM_TYPES.map(t => t.code) as [string, ...string[]]);
export type ExamType = z.infer<typeof ExamType>;

export const StudentStatus = z.enum(['ACTIVE', 'PENDING', 'TRANSFERRED', 'GRADUATED', 'DEACTIVATED']);
export type StudentStatus = z.infer<typeof StudentStatus>;

export const CbcPathway = z.enum(['STEM', 'SOCIAL_SCIENCES', 'ARTS_SPORTS']);
export type CbcPathway = z.infer<typeof CbcPathway>;

/**
 * `YYYY-MM-DD` — the wire format every date in this API is sent as, and what
 * an `<input type="date">` produces. Shared so the rule lives in one place.
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format');

/**
 * A date the caller may legitimately leave unset.
 *
 * An `<input type="date">` reports an empty string when it is blank or has
 * been cleared, so `''` means "not set" here and is normalised to `null`.
 * Without that, submitting a form with an optional date left blank failed the
 * `YYYY-MM-DD` check and the whole request was rejected as invalid.
 */
const optionalDate = z
    .preprocess(value => (value === '' ? null : value), isoDate.nullable())
    .optional();

/** A span must end after it starts. */
const endsAfterStart = (d: { start_date?: string; end_date?: string }) => !d.start_date || !d.end_date || d.end_date > d.start_date;
const ENDS_AFTER_START = { message: 'The end date must be after the start date', path: ['end_date'] };

export const academicYearSchema = z.object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    start_date: isoDate,
    end_date: isoDate,
}).refine(endsAfterStart, ENDS_AFTER_START);

export const termSchema = z.object({
    academic_year_id: z.string().uuid('Invalid academic year ID'),
    name: z.string().trim().min(1, 'Name is required').max(100),
    start_date: isoDate,
    end_date: isoDate,
    is_current: z.boolean().optional(),
    /** When the school closes for the mid-term break. */
    midterm_closing_date: optionalDate,
    /** When learners return after the mid-term break. */
    midterm_reopening_date: optionalDate,
    /** When learners return after this term ends (i.e. next term begins). */
    reopening_date: optionalDate,
}).refine(endsAfterStart, ENDS_AFTER_START);

/** Editing a term: any subset of its fields. */
export const termUpdateSchema = z.object({
    name: z.string().trim().min(1, 'Name is required').max(100).optional(),
    start_date: isoDate.optional(),
    end_date: isoDate.optional(),
    is_current: z.boolean().optional(),
    midterm_closing_date: optionalDate,
    midterm_reopening_date: optionalDate,
    reopening_date: optionalDate,
});

/** Editing an academic year. */
export const academicYearUpdateSchema = z.object({
    name: z.string().trim().min(1, 'Name is required').max(100).optional(),
    start_date: isoDate.optional(),
    end_date: isoDate.optional(),
});

export const academicLevelSchema = z.object({
    code: z.string().min(1, 'Code is required').max(20).toUpperCase(),
    name: z.string().min(1, 'Name is required').max(100),
});

export const gradeSchema = z.object({
    code: z.string().min(1, 'Code is required').max(20),
    name_display: z.string().min(1, 'Display name is required').max(100),
    academic_level_id: z.string().uuid('Invalid academic level ID'),
    numeric_order: z.number().int().min(0).max(20),
});

export const streamSchema = z.object({
    grade_id: z.string().uuid('Invalid grade ID'),
    name: z.string().trim().min(1, 'Name is required').max(50),
    full_name: z.string().trim().max(100).optional(),
});

/** Renaming a class: the grade stays, so only the names. */
export const streamUpdateSchema = z.object({
    name: z.string().trim().min(1, 'Name is required').max(50),
    full_name: z.string().trim().min(1, 'Full name is required').max(100),
});

export const subjectSchema = z.object({
    code: z.string().min(1, 'Code is required').max(20),
    name: z.string().min(1, 'Name is required').max(100),
    academic_level_id: z.string().uuid('Invalid academic level ID'),
    subject_type: z.enum(['CORE', 'ESSENTIAL', 'OPTIONAL']).optional().default('CORE'),
    display_order: z.number().int().min(0).optional().default(0),
    category: z.enum(['LANGUAGE', 'MATHEMATICS', 'SCIENCE', 'HUMANITY', 'TECHNICAL', 'CREATIVE']).optional().default('TECHNICAL'),
    grading_system_id: z.string().uuid('Invalid grading system ID').optional().nullable(),
});

/**
 * Adding a whole level's standard subjects at once.
 *
 * The catalogue in `subject-definitions` already carries the official CBC and
 * 8-4-4 subjects with their real codes; until now a school could only take them
 * one at a time, so most typed their own names instead and ended up with codes
 * like `MAT(ESSENTIAL)` that no curriculum band recognises.
 */
export const subjectsBulkSchema = z.object({
    level: z.enum([
        'CBC_PRE_PRIMARY',
        'CBC_LOWER_PRIMARY',
        'CBC_UPPER_PRIMARY',
        'CBC_JUNIOR_SCHOOL',
        'CBC_SENIOR_SCHOOL',
        '844_SECONDARY',
    ]),
    /** Only these standard codes from the band; omitted means the whole band. */
    codes: z.array(z.string().trim().min(1).max(20)).min(1).max(100).optional(),
});

export const subjectCombinationSchema = z.object({
    code: z.string().trim().min(1, 'Code is required').max(20).toUpperCase(),
    name: z.string().trim().min(1, 'Name is required').max(100),
    pathway: CbcPathway,
    track: z.string().max(100).optional().nullable(),
    subject_ids: z.array(z.string().uuid('Invalid subject ID')).length(3, 'Exactly 3 elective subjects are required'),
    is_active: z.boolean().optional().default(true),
});

export const subjectCombinationUpdateSchema = z.object({
    code: z.string().trim().min(1).max(20).toUpperCase().optional(),
    name: z.string().trim().min(1).max(100).optional(),
    pathway: CbcPathway.optional(),
    track: z.string().max(100).optional().nullable(),
    subject_ids: z.array(z.string().uuid('Invalid subject ID')).length(3, 'Exactly 3 elective subjects are required').optional(),
    is_active: z.boolean().optional(),
});

// student_ids are NOT validated as UUIDs: production stores TEXT Clerk IDs
export const bulkPathwayAssignSchema = z.object({
    student_ids: z.array(z.string().min(1)).min(1, 'Select at least one student').max(500),
    pathway: CbcPathway.optional().nullable(),
    track: z.string().max(100).optional().nullable(),
    subject_combination_id: z.string().uuid('Invalid combination ID').optional().nullable(),
});

export const gradingSystemScaleInputSchema = z.object({
    symbol: z.string().min(1, 'Grade is required').max(10),
    label: z.string().max(100).optional().default(''),
    // Bounds are a percentage (0-100) for SUBJECT systems, or a total-points
    // value for OVERALL systems (which can exceed 100 — e.g. best-7 tops out
    // at 84, but bigger scales are allowed), so the ceiling is generous here
    // and the exact meaning is enforced per system_kind in the handler.
    min_percentage: z.number().min(0).max(100000),
    max_percentage: z.number().min(0).max(100000),
    points: z.number().int().min(0).optional(),
}).refine(
    data => data.min_percentage <= data.max_percentage,
    { message: 'Low must be less than or equal to High' }
);

export const gradingSystemSchema = z.object({
    name: z.string().min(1, 'Name is required').max(100),
    description: z.string().max(500).optional(),
    academic_level_id: z.string().uuid('Invalid academic level ID'),
    system_kind: z.enum(['SUBJECT', 'OVERALL']).optional().default('SUBJECT'),
    scales: z.array(gradingSystemScaleInputSchema).max(20).optional(),
});

export const gradingScaleSchema = z.object({
    grading_system_id: z.string().uuid('Invalid grading system ID'),
    symbol: z.string().min(1, 'Symbol is required').max(10),
    label: z.string().min(1, 'Label is required').max(100),
    min_percentage: z.number().min(0).max(100),
    max_percentage: z.number().min(0).max(100),
    points: z.number().int().min(0).optional(),
    order_index: z.number().int().min(0),
}).refine(
    data => data.min_percentage <= data.max_percentage,
    { message: 'min_percentage must be less than or equal to max_percentage' }
);

export const examSchema = z.object({
    name: z.string().min(1, 'Exam name is required').max(200),
    exam_type: ExamType,
    academic_year_id: z.string().uuid('Invalid academic year ID'),
    term_id: z.string().uuid('Invalid term ID'),
    subject_id: z.string().uuid('Invalid subject ID'),
    grade_id: z.string().uuid('Invalid grade ID'),
    grade_stream_id: z.string().uuid('Invalid stream ID').optional(),
    max_score: z.number().positive().max(1000).default(100),
    exam_date: isoDate,
});

export const examMarkSchema = z.object({
    exam_id: z.string().uuid('Invalid exam ID'),
    student_id: z.string().uuid('Invalid student ID'),
    raw_score: z.number().min(0),
    remarks: z.string().max(500).optional(),
});

export const createUserSchema = z.object({
    first_name: z.string().min(1, 'First name is required').max(100),
    last_name: z.string().min(1, 'Last name is required').max(100),
    email: z.string().email('Invalid email'),
    phone: z.string().max(20).optional(),
    role: UserRole,
    school_id: z.string().uuid('Invalid school ID').optional(),
});

export const inviteUserSchema = z.object({
    first_name: z.string().trim().min(1, 'First name is required').max(100),
    last_name: z.string().trim().min(1, 'Last name is required').max(100),
    phone: z.string().trim().min(1, 'Phone is required').max(20),
    role: z.enum(['STUDENT', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'ADMIN', 'STAFF']),
    sequence_number: z.number().int().min(1).max(99999).default(1),
    admission_number: z.string().trim().max(50).optional(),
    grade_stream_id: z.string().uuid('Invalid stream ID').optional(),
    academic_level_id: z.string().uuid('Invalid academic level ID').optional(),
    class_teacher_grade_stream_id: z.string().uuid('Invalid stream ID').optional().nullable(),
    subject_teacher_subjects: z.array(z.object({
        subject_id: z.string().uuid('Invalid subject ID'),
        grade_id: z.string().uuid('Invalid grade ID'),
        grade_stream_id: z.string().uuid('Invalid stream ID').optional().nullable(),
    })).optional(),
    is_class_teacher: z.boolean().optional(),
    // Descriptive title for non-teaching STAFF (Bursar, Secretary, …). Required
    // for STAFF, ignored for other roles.
    job_title: z.string().trim().max(100).optional(),
}).refine(
    data => data.role !== 'STUDENT' || (data.admission_number && data.grade_stream_id && data.academic_level_id),
    { message: 'Students require: admission_number, grade_stream_id, academic_level_id' }
).refine(
    data => data.role !== 'STAFF' || !!data.job_title,
    { message: 'A staff role/title is required for staff members', path: ['job_title'] }
);

export const pendingInviteSchema = z.object({
    first_name: z.string().min(1, 'First name is required').max(100),
    last_name: z.string().min(1, 'Last name is required').max(100),
    phone: z.string().min(1, 'Phone is required').max(20),
    role: UserRole,
    school_id: z.string().uuid('Invalid school ID'),
    admission_number: z.string().max(50).optional(),
    grade_stream_id: z.string().uuid('Invalid stream ID').optional(),
    academic_level_id: z.string().uuid('Invalid academic level ID').optional(),
});

// ── Learner placement (CBC Senior School combinations, 8-4-4 electives) ──

const mathsCodeSchema = z.enum(['MATH_SS', 'MATH_ESS_SS']);

const placementTargetSchema = z.discriminatedUnion('type', [
    z.object({ type: z.literal('existing'), combinationId: z.string().uuid() }),
    z.object({ type: z.literal('official'), code: z.string().trim().min(1).max(20) }),
    z.object({
        type: z.literal('custom'),
        electiveCodes: z.array(z.string().trim().min(1).max(20)).length(3),
        pathway: CbcPathway,
        name: z.string().trim().min(1).max(100),
    }),
]);

// student_ids are NOT validated as UUIDs: production stores TEXT Clerk IDs
export const placementApplySchema = z.discriminatedUnion('mode', [
    z.object({
        mode: z.literal('senior'),
        grade_stream_id: z.string().uuid(),
        placements: z.array(z.object({
            student_id: z.string().min(1),
            target: placementTargetSchema,
            maths: mathsCodeSchema.nullable(),
        })).min(1).max(300),
    }),
    z.object({
        mode: z.literal('844'),
        grade_stream_id: z.string().uuid(),
        enrolments: z.array(z.object({
            student_id: z.string().min(1),
            subject_ids: z.array(z.string().uuid()).max(20),
        })).min(1).max(300),
    }),
]);
export type PlacementApplyInput = z.infer<typeof placementApplySchema>;

// ── Onboarding ───────────────────────────────────────────────


export const ONBOARDING_TERMS = ['Term 1', 'Term 2', 'Term 3'] as const;
export const CURRICULA = ['CBC', '844'] as const;
export type Curriculum = (typeof CURRICULA)[number];

/**
 * What a new school sets up before its first login. Grades are picked from
 * the standard list (never typed, which minted grades no curriculum rule
 * recognised); each grade gets named streams, or none for a school with one
 * class per grade.
 */
export const onboardingSchema = z.object({
    schoolName: z.string().trim().min(1, 'School name is required').max(200),
    schoolEmail: z.union([z.string().trim().email('Enter a valid school email').max(200), z.literal('')]).optional(),
    schoolPhone: z.string().trim().max(50).optional(),
    schoolAddress: z.string().trim().max(300).optional(),
    academicYear: z.string().regex(/^\d{4}$/, 'Enter the academic year, e.g. 2026'),
    term: z.object({
        name: z.enum(ONBOARDING_TERMS),
        start_date: isoDate,
        end_date: isoDate,
    }).refine(t => t.end_date > t.start_date, { message: 'The term must end after it starts', path: ['end_date'] }),
    curricula: z.array(z.enum(CURRICULA)).min(1, 'Pick at least one curriculum'),
    classes: z.array(z.object({
        grade_id: z.string().uuid(),
        /** Empty: the grade's single class, named after the grade. */
        streams: z.array(z.string().trim().min(1).max(50)).max(26),
    })).min(1, 'Add at least one class').max(40)
        .refine(list => new Set(list.map(c => c.grade_id)).size === list.length, 'Each grade can only be added once'),
    offerCompulsorySubjects: z.boolean(),
}).refine(d => d.term.start_date.startsWith(d.academicYear), {
    message: 'The term should start in the academic year you entered',
    path: ['term', 'start_date'],
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;
