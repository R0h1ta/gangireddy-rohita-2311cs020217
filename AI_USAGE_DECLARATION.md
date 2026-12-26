# AI Usage Declaration

## AI-Assisted Development

AI-assisted development tools were used during the development of LearnLens to support:

- Code generation and implementation assistance.
- Debugging and troubleshooting.
- UI/UX improvements.
- Code optimization and refactoring.
- Test case generation and validation.
- Technical documentation.

## AI Integration Within the Application

LearnLens integrates NVIDIA NIM (NVIDIA Inference Microservices) APIs through the NVIDIA API Catalog (build.nvidia.com) for LLM inference and the following AI-powered features:

- Assessment question generation.
- Learning material and study notes generation.
- Personalized learning recommendations.
- AI-powered student assistance.
- Coding problem generation.

AI-generated assessment questions require instructor approval before publication. MCQ grading is performed using deterministic server-side Python logic against approved answer keys stored in PostgreSQL. Coding submissions are evaluated against predefined test cases, rather than graded by AI.

## Responsibility and Validation

I take responsibility for the submitted implementation, its functionality, architectural decisions and technical correctness.
