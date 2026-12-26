# Known Limitations

## 1. Cloud Hosting and Cold Starts
The backend is hosted on Render's free tier. After periods of inactivity, the initial request may experience additional latency due to server startup.

## 2. AI API Dependency
AI-powered features depend on the availability, response times and usage limits of NVIDIA NIM APIs. AI-generated assessment questions require instructor review and approval to ensure accuracy and relevance.

## 3. AI Processing Time
Large learning materials may require additional processing time for text extraction and AI question generation. Background task processing could improve scalability in future versions.

## 4. Coding Assessment Support
The integrated coding assessment environment currently supports Python. Support for additional programming languages can be introduced in future versions.

## 5. Account Recovery
Automated email-based password recovery is currently outside the implementation scope. Account recovery is managed administratively.



