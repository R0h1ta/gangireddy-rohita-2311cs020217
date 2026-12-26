from __future__ import annotations

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Assessment,
    AssessmentAttempt,
    AssessmentStatus,
    AttemptAnswer,
    AttemptStatus,
    Course,
    Enrollment,
    Material,
    Question,
    QuestionStatus,
    Recommendation,
    User,
    UserRole,
)
from app.schemas import (
    AdminDashboardOut,
    CoursePerformanceRow,
    InstructorDashboardOut,
    RecentAttemptRow,
    RecommendationOut,
    StudentDashboardOut,
    TopicStat,
)


def get_visible_student_recommendations(
    db: Session,
    student_id: int,
    *,
    include_dismissed: bool = False,
    limit: int | None = None,
) -> list[Recommendation]:
    """Returns deduplicated recommendations for a student, strictly excluding any
    recommendation generated from an assessment whose results have not yet been released.
    Deduplicates by (course_id, normalized lowercase topic), keeping the newest entry.
    """
    stmt = (
        select(Recommendation)
        .outerjoin(Assessment, Recommendation.assessment_id == Assessment.id)
        .options(joinedload(Recommendation.course), joinedload(Recommendation.material))
        .where(
            Recommendation.student_id == student_id,
            or_(
                Recommendation.assessment_id.is_(None),
                Assessment.results_released.is_(True),
            ),
        )
        .order_by(Recommendation.created_at.desc(), Recommendation.id.desc())
    )
    if not include_dismissed:
        stmt = stmt.where(Recommendation.is_dismissed.is_(False))

    rows = db.scalars(stmt).all()
    if include_dismissed:
        return rows[:limit] if limit is not None else list(rows)

    deduped: list[Recommendation] = []
    seen_keys: set[tuple[int, str]] = set()
    for r in rows:
        key = (r.course_id, (r.topic or "").strip().lower())
        if key in seen_keys:
            continue
        seen_keys.add(key)
        deduped.append(r)
        if limit is not None and len(deduped) >= limit:
            break
    return deduped


def _to_recommendation_out(rec: Recommendation) -> RecommendationOut:
    return RecommendationOut(
        id=rec.id,
        student_id=rec.student_id,
        course_id=rec.course_id,
        course_code=rec.course.code if rec.course else None,
        course_title=rec.course.title if rec.course else None,
        assessment_id=rec.assessment_id,
        attempt_id=rec.attempt_id,
        material_id=rec.material_id,
        material_title=rec.material.title if rec.material else None,
        topic=rec.topic,
        score_percentage=rec.score_percentage,
        message=rec.message,
        ai_generated=rec.ai_generated,
        is_dismissed=rec.is_dismissed,
        created_at=rec.created_at,
    )


def _build_course_performance(db: Session, course_ids: list[int]) -> list[CoursePerformanceRow]:
    if not course_ids:
        return []
    courses = db.scalars(
        select(Course).where(Course.id.in_(course_ids)).order_by(Course.code)
    ).all()

    rows: list[CoursePerformanceRow] = []
    submitted_statuses = (AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED)

    for c in courses:
        enrolled = db.scalar(select(func.count(Enrollment.id)).where(Enrollment.course_id == c.id)) or 0
        assessments_count = db.scalar(select(func.count(Assessment.id)).where(Assessment.course_id == c.id)) or 0
        pending_q = (
            db.scalar(
                select(func.count(Question.id)).where(
                    Question.course_id == c.id,
                    Question.status == QuestionStatus.PENDING_REVIEW,
                )
            )
            or 0
        )
        agg = db.execute(
            select(
                func.count(AssessmentAttempt.id),
                func.avg(AssessmentAttempt.percentage),
                func.sum(case((AssessmentAttempt.passed.is_(True), 1), else_=0)),
            )
            .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
            .where(
                Assessment.course_id == c.id,
                AssessmentAttempt.status.in_(submitted_statuses),
            )
        ).one()
        subs_count = int(agg[0] or 0)
        avg_pct = round(float(agg[1]), 1) if agg[1] is not None else None
        pass_rate = round((int(agg[2] or 0) / subs_count) * 100.0, 1) if subs_count > 0 else None

        rows.append(
            CoursePerformanceRow(
                course_id=c.id,
                course_code=c.code,
                course_title=c.title,
                enrolled_students=int(enrolled),
                assessments_count=int(assessments_count),
                submissions_count=subs_count,
                average_score_pct=avg_pct,
                pass_rate_pct=pass_rate,
                pending_questions_count=int(pending_q),
            )
        )
    return rows


def get_topic_stats(
    db: Session,
    *,
    course_ids: list[int] | None = None,
    student_id: int | None = None,
) -> list[TopicStat]:
    submitted_statuses = (AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED)
    stmt = (
        select(
            Question.topic,
            Course.id,
            Course.code,
            func.count(func.distinct(AssessmentAttempt.id)),
            func.count(AttemptAnswer.id),
            func.sum(case((AttemptAnswer.is_correct.is_(True), 1), else_=0)),
        )
        .join(AttemptAnswer, AttemptAnswer.question_id == Question.id)
        .join(AssessmentAttempt, AttemptAnswer.attempt_id == AssessmentAttempt.id)
        .join(Course, Question.course_id == Course.id)
        .where(AssessmentAttempt.status.in_(submitted_statuses))
    )
    if course_ids is not None:
        if not course_ids:
            return []
        stmt = stmt.where(Course.id.in_(course_ids))
    if student_id is not None:
        stmt = stmt.where(AssessmentAttempt.student_id == student_id)

    stmt = stmt.group_by(Question.topic, Course.id, Course.code).order_by(Course.code, Question.topic)

    results = []
    for topic, c_id, c_code, attempts_cnt, q_cnt, correct_cnt in db.execute(stmt).all():
        q_cnt_int = int(q_cnt or 0)
        correct_int = int(correct_cnt or 0)
        acc = round((correct_int / q_cnt_int) * 100.0, 1) if q_cnt_int > 0 else 0.0
        results.append(
            TopicStat(
                topic=topic,
                course_id=c_id,
                course_code=c_code,
                attempts_count=int(attempts_cnt or 0),
                questions_answered=q_cnt_int,
                correct_count=correct_int,
                accuracy_pct=acc,
                needs_attention=acc < 50.0,
            )
        )
    return results


def _recent_attempts(
    db: Session,
    *,
    course_ids: list[int] | None = None,
    student_id: int | None = None,
    limit: int = 10,
) -> list[RecentAttemptRow]:
    submitted_statuses = (AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED)
    stmt = (
        select(AssessmentAttempt)
        .options(
            joinedload(AssessmentAttempt.assessment).joinedload(Assessment.course),
            joinedload(AssessmentAttempt.student),
        )
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .where(AssessmentAttempt.status.in_(submitted_statuses))
    )
    if course_ids is not None:
        if not course_ids:
            return []
        stmt = stmt.where(Assessment.course_id.in_(course_ids))
    if student_id is not None:
        stmt = stmt.where(AssessmentAttempt.student_id == student_id)

    stmt = stmt.order_by(AssessmentAttempt.submitted_at.desc()).limit(limit)
    rows: list[RecentAttemptRow] = []
    for a in db.scalars(stmt).all():
        rows.append(
            RecentAttemptRow(
                attempt_id=a.id,
                assessment_id=a.assessment_id,
                assessment_title=a.assessment.title,
                course_code=a.assessment.course.code,
                student_name=a.student.full_name,
                student_email=a.student.email,
                score=a.score if (student_id is None or a.assessment.results_released) else None,
                max_score=a.max_score if (student_id is None or a.assessment.results_released) else None,
                percentage=a.percentage if (student_id is None or a.assessment.results_released) else None,
                passed=a.passed if (student_id is None or a.assessment.results_released) else None,
                status=a.status,
                submitted_at=a.submitted_at,
                tab_switch_warnings=int(a.tab_switch_warnings or 0),
                termination_reason=a.termination_reason,
            )
        )
    return rows


def get_student_dashboard(db: Session, student_id: int) -> StudentDashboardOut:
    enrolled_course_ids = list(
        db.scalars(select(Enrollment.course_id).where(Enrollment.student_id == student_id)).all()
    )
    published_count = 0
    if enrolled_course_ids:
        published_count = (
            db.scalar(
                select(func.count(Assessment.id)).where(
                    Assessment.course_id.in_(enrolled_course_ids),
                    Assessment.status == AssessmentStatus.PUBLISHED,
                )
            )
            or 0
        )

    submitted_statuses = (AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED)
    agg = db.execute(
        select(
            func.count(AssessmentAttempt.id),
            func.avg(AssessmentAttempt.percentage),
            func.sum(case((AssessmentAttempt.passed.is_(True), 1), else_=0)),
        )
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .where(
            AssessmentAttempt.student_id == student_id,
            AssessmentAttempt.status.in_(submitted_statuses),
        )
    ).one()
    completed_count = int(agg[0] or 0)
    # Only surface aggregate percentage/pass rate from released assessments for student privacy/consistency
    released_agg = db.execute(
        select(
            func.count(AssessmentAttempt.id),
            func.avg(AssessmentAttempt.percentage),
            func.sum(case((AssessmentAttempt.passed.is_(True), 1), else_=0)),
        )
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .where(
            AssessmentAttempt.student_id == student_id,
            AssessmentAttempt.status.in_(submitted_statuses),
            Assessment.results_released.is_(True),
        )
    ).one()
    rel_count = int(released_agg[0] or 0)
    avg_pct = round(float(released_agg[1]), 1) if released_agg[1] is not None else None
    pass_rate = round((int(released_agg[2] or 0) / rel_count) * 100.0, 1) if rel_count > 0 else None

    # Topic stats only from released assessments for student view
    topic_stmt = (
        select(
            Question.topic,
            Course.id,
            Course.code,
            func.count(func.distinct(AssessmentAttempt.id)),
            func.count(AttemptAnswer.id),
            func.sum(case((AttemptAnswer.is_correct.is_(True), 1), else_=0)),
        )
        .join(AttemptAnswer, AttemptAnswer.question_id == Question.id)
        .join(AssessmentAttempt, AttemptAnswer.attempt_id == AssessmentAttempt.id)
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .join(Course, Question.course_id == Course.id)
        .where(
            AssessmentAttempt.student_id == student_id,
            AssessmentAttempt.status.in_(submitted_statuses),
            Assessment.results_released.is_(True),
        )
        .group_by(Question.topic, Course.id, Course.code)
        .order_by(Course.code, Question.topic)
    )
    topic_stats: list[TopicStat] = []
    for topic, c_id, c_code, attempts_cnt, q_cnt, correct_cnt in db.execute(topic_stmt).all():
        q_cnt_int = int(q_cnt or 0)
        correct_int = int(correct_cnt or 0)
        acc = round((correct_int / q_cnt_int) * 100.0, 1) if q_cnt_int > 0 else 0.0
        topic_stats.append(
            TopicStat(
                topic=topic,
                course_id=c_id,
                course_code=c_code,
                attempts_count=int(attempts_cnt or 0),
                questions_answered=q_cnt_int,
                correct_count=correct_int,
                accuracy_pct=acc,
                needs_attention=acc < 50.0,
            )
        )

    recs = get_visible_student_recommendations(db, student_id, include_dismissed=False, limit=12)

    return StudentDashboardOut(
        enrolled_courses_count=len(enrolled_course_ids),
        published_assessments_count=int(published_count),
        completed_assessments_count=completed_count,
        pending_assessments_count=max(0, int(published_count) - completed_count),
        average_score_pct=avg_pct,
        pass_rate_pct=pass_rate,
        topic_performance=topic_stats,
        recent_results=_recent_attempts(db, student_id=student_id, limit=8),
        recommendations=[_to_recommendation_out(r) for r in recs],
    )


def get_instructor_dashboard(db: Session, instructor_id: int) -> InstructorDashboardOut:
    course_ids = list(
        db.scalars(select(Course.id).where(Course.instructor_id == instructor_id)).all()
    )
    if not course_ids:
        return InstructorDashboardOut(
            courses_count=0,
            total_students=0,
            materials_count=0,
            pending_review_questions=0,
            approved_questions=0,
            published_assessments=0,
            total_submissions=0,
            average_score_pct=None,
            pass_rate_pct=None,
            course_performance=[],
            topic_performance=[],
            recent_submissions=[],
            at_risk_students=[],
        )

    total_students = (
        db.scalar(
            select(func.count(func.distinct(Enrollment.student_id))).where(
                Enrollment.course_id.in_(course_ids)
            )
        )
        or 0
    )
    materials_count = (
        db.scalar(select(func.count(Material.id)).where(Material.course_id.in_(course_ids))) or 0
    )
    pending_q = (
        db.scalar(
            select(func.count(Question.id)).where(
                Question.course_id.in_(course_ids),
                Question.status == QuestionStatus.PENDING_REVIEW,
            )
        )
        or 0
    )
    approved_q = (
        db.scalar(
            select(func.count(Question.id)).where(
                Question.course_id.in_(course_ids),
                Question.status == QuestionStatus.APPROVED,
            )
        )
        or 0
    )
    pub_assessments = (
        db.scalar(
            select(func.count(Assessment.id)).where(
                Assessment.course_id.in_(course_ids),
                Assessment.status == AssessmentStatus.PUBLISHED,
            )
        )
        or 0
    )
    submitted_statuses = (AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED)
    agg = db.execute(
        select(
            func.count(AssessmentAttempt.id),
            func.avg(AssessmentAttempt.percentage),
            func.sum(case((AssessmentAttempt.passed.is_(True), 1), else_=0)),
        )
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .where(
            Assessment.course_id.in_(course_ids),
            AssessmentAttempt.status.in_(submitted_statuses),
        )
    ).one()
    total_subs = int(agg[0] or 0)
    avg_pct = round(float(agg[1]), 1) if agg[1] is not None else None
    pass_rate = round((int(agg[2] or 0) / total_subs) * 100.0, 1) if total_subs > 0 else None

    # At-risk students: average score below 50% across instructor's courses
    at_risk_rows = db.execute(
        select(
            User.id,
            User.full_name,
            User.email,
            func.count(AssessmentAttempt.id),
            func.avg(AssessmentAttempt.percentage),
        )
        .join(AssessmentAttempt, AssessmentAttempt.student_id == User.id)
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .where(
            Assessment.course_id.in_(course_ids),
            AssessmentAttempt.status.in_(submitted_statuses),
        )
        .group_by(User.id, User.full_name, User.email)
        .having(func.avg(AssessmentAttempt.percentage) < 50.0)
        .order_by(func.avg(AssessmentAttempt.percentage).asc())
        .limit(10)
    ).all()
    at_risk = [
        {
            "student_id": r[0],
            "student_name": r[1],
            "student_email": r[2],
            "submissions_count": int(r[3]),
            "average_score_pct": round(float(r[4]), 1),
        }
        for r in at_risk_rows
    ]

    return InstructorDashboardOut(
        courses_count=len(course_ids),
        total_students=int(total_students),
        materials_count=int(materials_count),
        pending_review_questions=int(pending_q),
        approved_questions=int(approved_q),
        published_assessments=int(pub_assessments),
        total_submissions=total_subs,
        average_score_pct=avg_pct,
        pass_rate_pct=pass_rate,
        course_performance=_build_course_performance(db, course_ids),
        topic_performance=get_topic_stats(db, course_ids=course_ids),
        recent_submissions=_recent_attempts(db, course_ids=course_ids, limit=10),
        at_risk_students=at_risk,
    )


def get_admin_dashboard(db: Session) -> AdminDashboardOut:
    total_students = db.scalar(select(func.count(User.id)).where(User.role == UserRole.STUDENT)) or 0
    total_instructors = (
        db.scalar(select(func.count(User.id)).where(User.role == UserRole.INSTRUCTOR)) or 0
    )
    total_admins = db.scalar(select(func.count(User.id)).where(User.role == UserRole.ADMIN)) or 0
    total_courses = db.scalar(select(func.count(Course.id))) or 0
    total_enrollments = db.scalar(select(func.count(Enrollment.id))) or 0
    total_assessments = db.scalar(select(func.count(Assessment.id))) or 0
    pending_q = (
        db.scalar(
            select(func.count(Question.id)).where(Question.status == QuestionStatus.PENDING_REVIEW)
        )
        or 0
    )
    submitted_statuses = (AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED)
    agg = db.execute(
        select(
            func.count(AssessmentAttempt.id),
            func.avg(AssessmentAttempt.percentage),
            func.sum(case((AssessmentAttempt.passed.is_(True), 1), else_=0)),
        ).where(AssessmentAttempt.status.in_(submitted_statuses))
    ).one()
    total_subs = int(agg[0] or 0)
    avg_pct = round(float(agg[1]), 1) if agg[1] is not None else None
    pass_rate = round((int(agg[2] or 0) / total_subs) * 100.0, 1) if total_subs > 0 else None

    all_course_ids = list(db.scalars(select(Course.id).order_by(Course.code)).all())

    return AdminDashboardOut(
        total_students=int(total_students),
        total_instructors=int(total_instructors),
        total_admins=int(total_admins),
        total_courses=int(total_courses),
        total_enrollments=int(total_enrollments),
        total_assessments=int(total_assessments),
        total_submissions=total_subs,
        average_score_pct=avg_pct,
        pass_rate_pct=pass_rate,
        pending_review_questions=int(pending_q),
        course_performance=_build_course_performance(db, all_course_ids),
        recent_submissions=_recent_attempts(db, limit=12),
    )


def _performance_band(pct: float | None, completed: bool = True) -> str:
    if not completed:
        return "Pending"
    if pct is None:
        return "Awaiting Release"
    if pct >= 85.0:
        return "Excellent"
    if pct >= 70.0:
        return "Strong"
    if pct >= 50.0:
        return "Satisfactory"
    return "Needs Improvement"


def get_student_overall_report(db: Session, student: User):
    from app.models import CodeSubmission, CodingProblem
    from app.schemas import (
        StudentOverallReportOut,
        StudentReportAssessmentRow,
        StudentReportCourseRow,
    )

    enrolled_courses = db.scalars(
        select(Course)
        .join(Enrollment, Enrollment.course_id == Course.id)
        .where(Enrollment.student_id == student.id, Course.is_archived.is_(False))
        .order_by(Course.code)
    ).all()
    course_ids = [c.id for c in enrolled_courses]

    submitted_statuses = (
        AttemptStatus.SUBMITTED,
        AttemptStatus.AUTO_SUBMITTED,
    )

    course_rows: list[StudentReportCourseRow] = []
    total_materials = 0
    total_assigned = 0
    total_completed = 0
    courses_completed = 0

    for c in enrolled_courses:
        mat_cnt = db.scalar(select(func.count(Material.id)).where(Material.course_id == c.id)) or 0
        ass_total = (
            db.scalar(
                select(func.count(Assessment.id)).where(
                    Assessment.course_id == c.id,
                    Assessment.status.in_([AssessmentStatus.PUBLISHED, AssessmentStatus.CLOSED]),
                )
            )
            or 0
        )
        ass_done = (
            db.scalar(
                select(func.count(AssessmentAttempt.id))
                .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
                .where(
                    Assessment.course_id == c.id,
                    AssessmentAttempt.student_id == student.id,
                    AssessmentAttempt.status.in_(submitted_statuses),
                )
            )
            or 0
        )
        pct = round((ass_done / ass_total) * 100.0, 1) if ass_total > 0 else 0.0
        if ass_total > 0 and ass_done >= ass_total:
            c_status = "Completed"
            courses_completed += 1
        elif ass_done > 0:
            c_status = "In Progress"
        else:
            c_status = "Just Started"

        total_materials += int(mat_cnt)
        total_assigned += int(ass_total)
        total_completed += int(ass_done)
        course_rows.append(
            StudentReportCourseRow(
                course_id=c.id,
                course_code=c.code,
                course_title=c.title,
                department=c.department,
                materials_count=int(mat_cnt),
                assessments_total=int(ass_total),
                assessments_completed=int(ass_done),
                progress_pct=pct,
                status=c_status,
            )
        )

    # Full assessment report rows across enrolled courses
    ass_rows: list[StudentReportAssessmentRow] = []
    if course_ids:
        assessments = db.scalars(
            select(Assessment)
            .options(joinedload(Assessment.course))
            .where(
                Assessment.course_id.in_(course_ids),
                Assessment.status.in_([AssessmentStatus.PUBLISHED, AssessmentStatus.CLOSED]),
            )
            .order_by(Assessment.created_at.desc())
        ).all()
        attempts_map = {
            a.assessment_id: a
            for a in db.scalars(
                select(AssessmentAttempt).where(AssessmentAttempt.student_id == student.id)
            ).all()
        }
        for a in assessments:
            att = attempts_map.get(a.id)
            if not att or att.status == AttemptStatus.IN_PROGRESS:
                ass_rows.append(
                    StudentReportAssessmentRow(
                        assessment_id=a.id,
                        attempt_id=att.id if att else None,
                        assessment_title=a.title,
                        course_code=a.course.code,
                        completed_at=None,
                        status="in_progress" if att else "pending",
                        max_marks=a.total_marks,
                        marks_obtained=None,
                        score_pct=None,
                        performance_band="In Progress" if att else "Pending",
                    )
                )
            else:
                show_score = a.results_released
                pct = att.percentage if show_score else None
                band = _performance_band(pct, completed=True)
                ass_rows.append(
                    StudentReportAssessmentRow(
                        assessment_id=a.id,
                        attempt_id=att.id,
                        assessment_title=a.title,
                        course_code=a.course.code,
                        completed_at=att.submitted_at,
                        status=att.status.value,
                        max_marks=att.max_score if att.max_score is not None else a.total_marks,
                        marks_obtained=att.score if show_score else None,
                        score_pct=pct,
                        performance_band=band,
                    )
                )

    questions_attempted = (
        db.scalar(
            select(func.count(AttemptAnswer.id))
            .join(AssessmentAttempt, AttemptAnswer.attempt_id == AssessmentAttempt.id)
            .where(
                AssessmentAttempt.student_id == student.id,
                AttemptAnswer.selected_option.is_not(None),
            )
        )
        or 0
    )

    rel_agg = db.execute(
        select(
            func.count(AssessmentAttempt.id),
            func.avg(AssessmentAttempt.percentage),
            func.sum(case((AssessmentAttempt.passed.is_(True), 1), else_=0)),
        )
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .where(
            AssessmentAttempt.student_id == student.id,
            AssessmentAttempt.status.in_(submitted_statuses),
            Assessment.results_released.is_(True),
        )
    ).one()
    rel_cnt = int(rel_agg[0] or 0)
    avg_score = round(float(rel_agg[1]), 1) if rel_agg[1] is not None else None
    pass_rate = round((int(rel_agg[2] or 0) / rel_cnt) * 100.0, 1) if rel_cnt > 0 else None

    overall_progress = round((total_completed / total_assigned) * 100.0, 1) if total_assigned > 0 else 0.0
    coding_total = (
        db.scalar(
            select(func.count(CodingProblem.id)).where(
                CodingProblem.course_id.in_(course_ids),
                CodingProblem.status == QuestionStatus.APPROVED,
            )
        )
        if course_ids
        else 0
    ) or 0
    coding_solved = (
        db.scalar(
            select(func.count(func.distinct(CodeSubmission.problem_id))).where(
                CodeSubmission.student_id == student.id,
                CodeSubmission.status == "accepted",
            )
        )
        or 0
    )
    active_recs = len(get_visible_student_recommendations(db, student.id, include_dismissed=False))

    return StudentOverallReportOut(
        student_id=student.id,
        full_name=student.full_name,
        email=student.email,
        role=student.role.value,
        avatar_url=student.avatar_url,
        member_since=student.created_at,
        tests_assigned=total_assigned,
        tests_completed=total_completed,
        questions_attempted=int(questions_attempted),
        average_score_pct=avg_score,
        pass_rate_pct=pass_rate,
        total_courses=len(enrolled_courses),
        total_materials=total_materials,
        courses_completed=courses_completed,
        overall_progress_pct=overall_progress,
        overall_band=_performance_band(avg_score, completed=(rel_cnt > 0)),
        coding_solved_count=int(coding_solved),
        coding_total_count=int(coding_total),
        active_recommendations_count=int(active_recs),
        courses=course_rows,
        assessments=ass_rows,
    )
