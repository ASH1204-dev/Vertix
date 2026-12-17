class VertixError(Exception):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


class InferenceWindowFull(VertixError):
    def __init__(self, seconds: float):
        super().__init__('The online inference budget for this minute is exhausted. Retry shortly.', 429)
        self.seconds = seconds
