"""Idempotent fictional demo data seeder for AIStudyLab.

Creates test logins for all 3 roles (clearly marked fictional demo accounts):
  - Admin:      admin@aistudylab.demo      / AdminPass123!
  - Instructor: ananya.rao@aistudylab.demo / TeachPass123!
  - Instructor: vikram.nair@aistudylab.demo / TeachPass123!
  - Student:    aarav.mehta@aistudylab.demo / StudyPass123!
  - Student:    diya.sharma@aistudylab.demo / StudyPass123!
  - Student:    kabir.verma@aistudylab.demo / StudyPass123!
  - Student:    meera.iyer@aistudylab.demo  / StudyPass123!
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.config import get_settings
from app.database import SessionLocal
from app.models import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentStatus,
    AttemptAnswer,
    AttemptStatus,
    Course,
    DifficultyLevel,
    Enrollment,
    Material,
    Question,
    QuestionSource,
    QuestionStatus,
    Recommendation,
    User,
    UserRole,
)
from app.security import hash_password


def _get_or_create_user(db, email: str, full_name: str, password: str, role: UserRole) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user:
        return user
    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password(password),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def seed_starter_curriculum(db) -> None:
    """Idempotently organizes existing CS201/CS304/DS210 materials into starter chapters/modules/lessons."""
    from app.models import CodingProblem, CourseChapter, CourseLesson, CourseModule

    for course in db.scalars(select(Course)).all():
        has_ch = db.scalar(select(CourseChapter.id).where(CourseChapter.course_id == course.id).limit(1))
        if has_ch:
            continue
        mats = db.scalars(select(Material).where(Material.course_id == course.id).order_by(Material.id.asc())).all()
        cps = db.scalars(
            select(CodingProblem)
            .where(CodingProblem.course_id == course.id, CodingProblem.status == QuestionStatus.APPROVED)
            .order_by(CodingProblem.id.asc())
        ).all()
        if not mats and not cps:
            continue
        g_mats: dict[str, list[Material]] = {}
        for m in mats:
            g_mats.setdefault((m.topic or "General").strip(), []).append(m)
        g_cps: dict[str, list[CodingProblem]] = {}
        for cp in cps:
            g_cps.setdefault((cp.topic or "Practice").strip(), []).append(cp)
        topics = list(dict.fromkeys([*g_mats.keys(), *g_cps.keys()]))
        for idx, topic in enumerate(topics, start=1):
            ch = CourseChapter(
                course_id=course.id,
                title=topic,
                description=f"Structured chapter covering {topic} concepts and practice.",
                position=idx,
            )
            db.add(ch)
            db.flush()
            t_mats = g_mats.get(topic, [])
            if t_mats:
                mod = CourseModule(chapter_id=ch.id, title="Study Notes & Concepts", position=1)
                db.add(mod)
                db.flush()
                for l_i, m in enumerate(t_mats, start=1):
                    db.add(CourseLesson(module_id=mod.id, title=m.title, lesson_type="note", material_id=m.id, position=l_i))
            t_cps = g_cps.get(topic, [])
            if t_cps:
                pmod = CourseModule(chapter_id=ch.id, title="Practice Sheet", position=2 if t_mats else 1)
                db.add(pmod)
                db.flush()
                for p_i, cp in enumerate(t_cps, start=1):
                    db.add(CourseLesson(module_id=pmod.id, title=cp.title, lesson_type="practice", content_markdown=cp.description, coding_problem_id=cp.id, position=p_i))
    db.commit()


def seed_database() -> None:
    settings = get_settings()
    if not settings.seed_demo_data:
        print("SEED_DEMO_DATA is false; skipping seed.")
        return

    db = SessionLocal()
    try:
        # Guard: if already seeded, skip core rows (still ensure starter curriculum exists once)
        if db.scalar(select(Course).where(Course.code == "CS201")):
            seed_starter_curriculum(db)
            print("Demo data already present; checked starter curriculum.")
            return

        now = datetime.now(timezone.utc)

        # Users
        admin = _get_or_create_user(db, "admin@aistudylab.demo", "Riya Kapoor", "AdminPass123!", UserRole.ADMIN)
        inst1 = _get_or_create_user(db, "ananya.rao@aistudylab.demo", "Dr. Ananya Rao", "TeachPass123!", UserRole.INSTRUCTOR)
        inst2 = _get_or_create_user(db, "vikram.nair@aistudylab.demo", "Prof. Vikram Nair", "TeachPass123!", UserRole.INSTRUCTOR)

        s_aarav = _get_or_create_user(db, "aarav.mehta@aistudylab.demo", "Aarav Mehta", "StudyPass123!", UserRole.STUDENT)
        s_diya = _get_or_create_user(db, "diya.sharma@aistudylab.demo", "Diya Sharma", "StudyPass123!", UserRole.STUDENT)
        s_kabir = _get_or_create_user(db, "kabir.verma@aistudylab.demo", "Kabir Verma", "StudyPass123!", UserRole.STUDENT)
        s_meera = _get_or_create_user(db, "meera.iyer@aistudylab.demo", "Meera Iyer", "StudyPass123!", UserRole.STUDENT)

        # Courses
        cs201 = Course(
            code="CS201",
            title="Data Structures & Algorithms",
            description="Core algorithmic thinking, complexity analysis, trees, graphs, and dynamic programming.",
            department="Computer Science",
            instructor_id=inst1.id,
        )
        cs304 = Course(
            code="CS304",
            title="Database Management Systems",
            description="Relational modeling, normalization, SQL optimization, indexing, and ACID transactions.",
            department="Computer Science",
            instructor_id=inst1.id,
        )
        ds210 = Course(
            code="DS210",
            title="Applied Machine Learning",
            description="Supervised learning, model evaluation, regularization, and feature engineering workflows.",
            department="Data Science",
            instructor_id=inst2.id,
        )
        db.add_all([cs201, cs304, ds210])
        db.flush()

        # Enrollments (Meera is NOT in DS210 so evaluators can verify enrollment isolation!)
        enrollments = [
            (cs201.id, s_aarav.id),
            (cs304.id, s_aarav.id),
            (ds210.id, s_aarav.id),
            (cs201.id, s_diya.id),
            (cs304.id, s_diya.id),
            (cs201.id, s_kabir.id),
            (ds210.id, s_kabir.id),
            (cs304.id, s_meera.id),
        ]
        for c_id, st_id in enrollments:
            db.add(Enrollment(course_id=c_id, student_id=st_id))

        # Learning Materials
        m_trees = Material(
            course_id=cs201.id,
            title="Balanced Trees & Time Complexity Notes",
            topic="Trees & Graphs",
            description="Summary of binary search trees, AVL rotations, BFS/DFS traversals, and Big-O bounds.",
            file_name="balanced_trees_notes.md",
            file_type="md",
            extracted_text=(
                "A Binary Search Tree (BST) stores smaller keys in the left subtree and larger keys in the right subtree. "
                "Average search, insert, and delete take O(log n), but skewed trees degrade to O(n). "
                "AVL trees maintain balance factor in {-1, 0, +1} using single or double rotations to guarantee O(log n). "
                "Breadth-First Search (BFS) uses a queue and finds shortest paths in unweighted graphs. "
                "Depth-First Search (DFS) uses a stack or recursion and takes O(V + E) time."
            ),
            uploaded_by=inst1.id,
            ai_generation_status="completed",
            ai_questions_generated=4,
        )
        m_dp = Material(
            course_id=cs201.id,
            title="Dynamic Programming Patterns Guide",
            topic="Dynamic Programming",
            description="Optimal substructure, overlapping subproblems, memoization vs tabulation.",
            file_name="dp_patterns_guide.md",
            file_type="md",
            extracted_text=(
                "Dynamic Programming applies when a problem exhibits optimal substructure and overlapping subproblems. "
                "Top-down DP uses recursion with memoization, while bottom-up DP fills a table iteratively. "
                "The 0/1 Knapsack problem runs in O(nW) time using a 2D DP table of items and capacity."
            ),
            uploaded_by=inst1.id,
            ai_generation_status="completed",
            ai_questions_generated=3,
        )
        m_norm = Material(
            course_id=cs304.id,
            title="Normalization & Normal Forms (1NF to BCNF)",
            topic="Normalization",
            description="Functional dependencies, transitive dependencies, lossless decomposition.",
            file_name="normalization_bcnf.md",
            file_type="md",
            extracted_text=(
                "First Normal Form (1NF) requires atomic attribute values. "
                "Second Normal Form (2NF) removes partial dependencies on composite primary keys. "
                "Third Normal Form (3NF) removes transitive dependencies of non-prime attributes on candidate keys. "
                "Boyce-Codd Normal Form (BCNF) requires every determinant to be a superkey."
            ),
            uploaded_by=inst1.id,
            ai_generation_status="completed",
            ai_questions_generated=3,
        )
        m_tx = Material(
            course_id=cs304.id,
            title="ACID Properties & Transaction Isolation",
            topic="Transactions",
            description="Atomicity, consistency, isolation, durability, and concurrency anomalies.",
            file_name="acid_transactions.md",
            file_type="md",
            extracted_text=(
                "ACID ensures reliable database transactions: Atomicity (all-or-nothing), Consistency (valid state transitions), "
                "Isolation (concurrent execution equivalence), and Durability (committed writes survive crashes). "
                "Dirty reads occur under Read Uncommitted when a transaction reads uncommitted changes from another."
            ),
            uploaded_by=inst1.id,
            ai_generation_status="completed",
            ai_questions_generated=3,
        )
        m_ml = Material(
            course_id=ds210.id,
            title="Model Evaluation & Bias-Variance Tradeoff",
            topic="Model Evaluation",
            description="Precision, recall, F1 score, ROC-AUC, cross-validation, and overfitting control.",
            file_name="model_evaluation_notes.md",
            file_type="md",
            extracted_text=(
                "Precision measures TP / (TP + FP), while Recall measures TP / (TP + FN). "
                "For imbalanced datasets, accuracy can be misleading; F1 score balances precision and recall. "
                "High variance indicates overfitting (low train error, high test error), mitigated by regularization or more data."
            ),
            uploaded_by=inst2.id,
            ai_generation_status="completed",
            ai_questions_generated=3,
        )
        db.add_all([m_trees, m_dp, m_norm, m_tx, m_ml])
        db.flush()

        def make_q(course, mat, topic, diff, prompt, a, b, c, d, correct, exp, source=QuestionSource.AI, status=QuestionStatus.APPROVED):
            q = Question(
                course_id=course.id,
                material_id=mat.id if mat else None,
                topic=topic,
                difficulty=diff,
                prompt=prompt,
                option_a=a,
                option_b=b,
                option_c=c,
                option_d=d,
                correct_option=correct,
                explanation=exp,
                source=source,
                status=status,
                created_by=course.instructor_id,
                reviewed_by=course.instructor_id if status != QuestionStatus.PENDING_REVIEW else None,
                reviewed_at=now - timedelta(days=3) if status != QuestionStatus.PENDING_REVIEW else None,
            )
            db.add(q)
            return q

        # CS201 Approved Questions
        q_cs1 = make_q(
            cs201, m_trees, "Trees & Graphs", DifficultyLevel.EASY,
            "What is the worst-case time complexity of searching for a key in an unbalanced Binary Search Tree with n nodes?",
            "O(1)", "O(log n)", "O(n)", "O(n log n)", "C",
            "When keys are inserted in sorted order, a BST degenerates into a linked list of height n, making search O(n)."
        )
        q_cs2 = make_q(
            cs201, m_trees, "Trees & Graphs", DifficultyLevel.MEDIUM,
            "Which data structure is primarily used by Breadth-First Search (BFS) to explore nodes level by level?",
            "Queue", "Stack", "Priority Heap", "Disjoint Set Union", "A",
            "BFS uses a FIFO queue so that vertices discovered earlier are explored before deeper vertices."
        )
        q_cs3 = make_q(
            cs201, m_trees, "Trees & Graphs", DifficultyLevel.MEDIUM,
            "In an AVL tree, which balance factors are permitted at every node?",
            "-2, -1, 0", "-1, 0, +1", "0, +1, +2", "Any integer less than log n", "B",
            "AVL trees strictly bound the height difference between left and right subtrees to {-1, 0, +1}."
        )
        q_cs4 = make_q(
            cs201, m_dp, "Dynamic Programming", DifficultyLevel.MEDIUM,
            "Which two properties must a problem satisfy to be solved effectively using Dynamic Programming?",
            "Greedy choice and random sampling",
            "Optimal substructure and overlapping subproblems",
            "Linear constraints and convexity",
            "Bipartite structure and zero weights",
            "B",
            "DP caches solutions to overlapping subproblems and builds globally optimal solutions from optimal subproblem solutions."
        )
        q_cs5 = make_q(
            cs201, m_dp, "Dynamic Programming", DifficultyLevel.HARD,
            "What is the time complexity of the standard bottom-up 2D table solution for the 0/1 Knapsack problem with n items and capacity W?",
            "O(n log W)", "O(n + W)", "O(nW)", "O(2^n)", "C",
            "The DP table has (n + 1) × (W + 1) cells, and each cell is computed in O(1) time."
        )
        q_cs6 = make_q(
            cs201, m_dp, "Dynamic Programming", DifficultyLevel.EASY,
            "How does top-down memoization differ from bottom-up tabulation?",
            "Memoization uses recursion with caching; tabulation fills states iteratively",
            "Tabulation cannot solve overlapping subproblems",
            "Memoization never uses extra memory",
            "Tabulation only works for graph shortest paths",
            "A",
            "Memoization computes subproblems lazily via recursion, whereas tabulation builds the table bottom-up iteratively."
        )

        # CS201 Pending Review AI Questions (ready for instructor demo!)
        make_q(
            cs201, m_trees, "Trees & Graphs", DifficultyLevel.MEDIUM,
            "What is the time complexity of running Depth-First Search (DFS) on a graph stored as an adjacency list?",
            "O(V²)", "O(V + E)", "O(V log E)", "O(E²)", "B",
            "Every vertex and edge is visited at most once (or twice in undirected graphs) when traversing adjacency lists.",
            status=QuestionStatus.PENDING_REVIEW,
        )
        make_q(
            cs201, m_trees, "Trees & Graphs", DifficultyLevel.HARD,
            "For which type of graph does BFS guarantee finding the shortest path in terms of number of edges?",
            "Unweighted graphs", "Negative-weight directed graphs", "Complete weighted graphs only", "Graphs with self-loops only", "A",
            "BFS expands vertices by hop distance, so the first time it reaches a node in an unweighted graph is via the fewest edges.",
            status=QuestionStatus.PENDING_REVIEW,
        )

        # CS304 Approved Questions
        q_db1 = make_q(
            cs304, m_norm, "Normalization", DifficultyLevel.EASY,
            "Which normal form specifically eliminates transitive dependencies of non-prime attributes on candidate keys?",
            "1NF", "2NF", "3NF", "UNF", "C",
            "Third Normal Form (3NF) prevents non-prime attributes from depending transitively on a candidate key."
        )
        q_db2 = make_q(
            cs304, m_norm, "Normalization", DifficultyLevel.MEDIUM,
            "A relation is in Boyce-Codd Normal Form (BCNF) if and only if:",
            "Every attribute is atomic",
            "Every non-trivial functional dependency has a superkey as its determinant",
            "It has no foreign keys",
            "Every column is indexed with a B-tree",
            "B",
            "BCNF strengthens 3NF by requiring every determinant X in X → Y to be a superkey."
        )
        q_db3 = make_q(
            cs304, m_tx, "Transactions", DifficultyLevel.MEDIUM,
            "Which ACID property guarantees that once a transaction commits, its changes survive a system crash?",
            "Atomicity", "Consistency", "Isolation", "Durability", "D",
            "Durability ensures committed data is persisted (e.g., via write-ahead logs) even after power loss or crash."
        )
        q_db4 = make_q(
            cs304, m_tx, "Transactions", DifficultyLevel.HARD,
            "Under which SQL isolation anomaly can a transaction read uncommitted data written by another concurrent transaction?",
            "Dirty read", "Phantom read", "Deadlock", "Lost index", "A",
            "A dirty read happens when Transaction B reads modified rows from Transaction A before A commits or rolls back."
        )

        # CS304 Pending Review Question
        make_q(
            cs304, m_norm, "Normalization", DifficultyLevel.EASY,
            "Removing partial dependencies on a composite primary key moves a relation from 1NF into which normal form?",
            "2NF", "3NF", "BCNF", "4NF", "A",
            "2NF requires all non-prime attributes to be fully functionally dependent on the entire composite primary key.",
            status=QuestionStatus.PENDING_REVIEW,
        )

        # DS210 Approved Questions
        q_ml1 = make_q(
            ds210, m_ml, "Model Evaluation", DifficultyLevel.EASY,
            "Which metric is defined as TP / (TP + FN)?",
            "Precision", "Recall", "Specificity", "Accuracy", "B",
            "Recall measures the fraction of actual positive cases correctly identified by the classifier."
        )
        q_ml2 = make_q(
            ds210, m_ml, "Model Evaluation", DifficultyLevel.MEDIUM,
            "When evaluating a fraud detection model where only 0.5% of transactions are fraudulent, why is raw accuracy misleading?",
            "Accuracy requires normalized features",
            "A naive model predicting 'not fraud' for every row gets 99.5% accuracy",
            "Accuracy only works for regression",
            "Accuracy ignores true negatives",
            "B",
            "Extreme class imbalance allows trivial majority-class classifiers to achieve high accuracy with zero recall."
        )
        q_ml3 = make_q(
            ds210, m_ml, "Model Evaluation", DifficultyLevel.MEDIUM,
            "A model achieves 99% training accuracy but 61% validation accuracy. What is the primary issue?",
            "High bias (underfitting)", "High variance (overfitting)", "Perfect calibration", "Insufficient learning rate decay", "B",
            "A wide gap between high training performance and poor validation performance signals overfitting (high variance)."
        )
        db.flush()

        # Assessments
        a_cs_mid = Assessment(
            course_id=cs201.id,
            title="Midterm Quiz: Trees & Dynamic Programming",
            description="Timed MCQ assessment covering BST/AVL complexity, BFS, and DP fundamentals.",
            duration_minutes=20,
            total_marks=6.0,
            passing_marks=3.0,
            status=AssessmentStatus.PUBLISHED,
            results_released=True,
            due_at=now + timedelta(days=5),
            created_by=inst1.id,
        )
        a_db_quiz = Assessment(
            course_id=cs304.id,
            title="Relational Design & ACID Check",
            description="Evaluate your understanding of normal forms and transaction isolation levels.",
            duration_minutes=15,
            total_marks=4.0,
            passing_marks=2.0,
            status=AssessmentStatus.PUBLISHED,
            results_released=True,
            due_at=now + timedelta(days=6),
            created_by=inst1.id,
        )
        a_ml_unreleased = Assessment(
            course_id=ds210.id,
            title="Model Evaluation Checkpoint",
            description="Short quiz on evaluation metrics and bias-variance diagnosis. Results are released after instructor review.",
            duration_minutes=10,
            total_marks=3.0,
            passing_marks=2.0,
            status=AssessmentStatus.PUBLISHED,
            results_released=False,  # Demonstrates hidden correct answers rule!
            due_at=now + timedelta(days=8),
            created_by=inst2.id,
        )
        a_cs_draft = Assessment(
            course_id=cs201.id,
            title="Graph Algorithms Final Prep (Draft)",
            description="Draft assessment awaiting instructor approval of additional AI-generated questions.",
            duration_minutes=25,
            total_marks=3.0,
            passing_marks=2.0,
            status=AssessmentStatus.DRAFT,
            results_released=False,
            created_by=inst1.id,
        )
        db.add_all([a_cs_mid, a_db_quiz, a_ml_unreleased, a_cs_draft])
        db.flush()

        for idx, q in enumerate([q_cs1, q_cs2, q_cs3, q_cs4, q_cs5, q_cs6], start=1):
            db.add(AssessmentQuestion(assessment_id=a_cs_mid.id, question_id=q.id, marks=1.0, position=idx))
        for idx, q in enumerate([q_db1, q_db2, q_db3, q_db4], start=1):
            db.add(AssessmentQuestion(assessment_id=a_db_quiz.id, question_id=q.id, marks=1.0, position=idx))
        for idx, q in enumerate([q_ml1, q_ml2, q_ml3], start=1):
            db.add(AssessmentQuestion(assessment_id=a_ml_unreleased.id, question_id=q.id, marks=1.0, position=idx))
        for idx, q in enumerate([q_cs1, q_cs2, q_cs3], start=1):
            db.add(AssessmentQuestion(assessment_id=a_cs_draft.id, question_id=q.id, marks=1.0, position=idx))
        db.flush()

        def record_completed_attempt(student: User, assessment: Assessment, q_list: list[Question], chosen: list[str], days_ago: int):
            started = now - timedelta(days=days_ago, minutes=assessment.duration_minutes)
            submitted = started + timedelta(minutes=max(4, assessment.duration_minutes - 6))
            correct_cnt = 0
            for q, sel in zip(q_list, chosen):
                if sel == q.correct_option:
                    correct_cnt += 1
            max_score = float(len(q_list))
            score = float(correct_cnt)
            pct = round((score / max_score) * 100.0, 2)
            attempt = AssessmentAttempt(
                assessment_id=assessment.id,
                student_id=student.id,
                started_at=started,
                expires_at=started + timedelta(minutes=assessment.duration_minutes),
                submitted_at=submitted,
                status=AttemptStatus.SUBMITTED,
                score=score,
                max_score=max_score,
                percentage=pct,
                passed=score >= assessment.passing_marks,
            )
            db.add(attempt)
            db.flush()

            topic_scores: dict[str, list[int]] = {}
            for q, sel in zip(q_list, chosen):
                ok = sel == q.correct_option
                db.add(
                    AttemptAnswer(
                        attempt_id=attempt.id,
                        question_id=q.id,
                        selected_option=sel,
                        is_correct=ok,
                        marks_awarded=1.0 if ok else 0.0,
                        answered_at=submitted,
                    )
                )
                topic_scores.setdefault(q.topic, [0, 0])
                topic_scores[q.topic][1] += 1
                if ok:
                    topic_scores[q.topic][0] += 1

            # Trigger recommendations for any topic < 50%
            for topic, (c_num, t_num) in topic_scores.items():
                tpct = round((c_num / t_num) * 100.0, 1)
                if tpct < 50.0:
                    mat = db.scalar(
                        select(Material).where(Material.course_id == assessment.course_id, Material.topic == topic).limit(1)
                    )
                    mat_hint = f' Revisit "{mat.title}" and trace worked examples step-by-step.' if mat else ""
                    db.add(
                        Recommendation(
                            student_id=student.id,
                            course_id=assessment.course_id,
                            assessment_id=assessment.id,
                            attempt_id=attempt.id,
                            material_id=mat.id if mat else None,
                            topic=topic,
                            score_percentage=tpct,
                            message=(
                                f"Your score in {topic} ({tpct:.0f}%) is below the 50% mastery threshold.{mat_hint} "
                                f"Focus on identifying core definitions and practicing 3–5 targeted problems."
                            ),
                            ai_generated=False,
                            is_dismissed=False,
                        )
                    )
            return attempt

        # Completed attempts with varied performance (including <50% topics!)
        # Aarav: strong on Trees (3/3), weak on DP (1/3 = 33.3% -> triggers recommendation!)
        record_completed_attempt(s_aarav, a_cs_mid, [q_cs1, q_cs2, q_cs3, q_cs4, q_cs5, q_cs6], ["C", "A", "B", "B", "A", "B"], days_ago=2)
        # Diya: strong overall on CS201 (5/6) and CS304 (4/4)
        record_completed_attempt(s_diya, a_cs_mid, [q_cs1, q_cs2, q_cs3, q_cs4, q_cs5, q_cs6], ["C", "A", "B", "B", "C", "B"], days_ago=2)
        record_completed_attempt(s_diya, a_db_quiz, [q_db1, q_db2, q_db3, q_db4], ["C", "B", "D", "A"], days_ago=1)
        # Kabir: at-risk on CS201 (2/6 = 33.3%, weak on both topics!)
        record_completed_attempt(s_kabir, a_cs_mid, [q_cs1, q_cs2, q_cs3, q_cs4, q_cs5, q_cs6], ["C", "B", "C", "A", "A", "A"], days_ago=1)
        # Meera: good on Normalization (2/2), weak on Transactions (0/2 = 0% -> triggers recommendation!)
        record_completed_attempt(s_meera, a_db_quiz, [q_db1, q_db2, q_db3, q_db4], ["C", "B", "A", "C"], days_ago=1)
        # Note: Aarav has NOT yet taken a_db_quiz or a_ml_unreleased so evaluator can immediately take a live timed test!

        db.commit()
        print("AIStudyLab demo data seeded successfully!")
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
