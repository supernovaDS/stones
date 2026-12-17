import { ZodError } from "zod";

export const errorHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        message: "Invalid request body",
        details: err.flatten()
      }
    });
    return;
  }

  if (
    err?.type === "entity.too.large" ||
    err?.status === 413 ||
    err?.statusCode === 413
  ) {
    res.status(413).json({
      error: "Request payload too large"
    });
    return;
  }

  if (
    err?.type === "entity.parse.failed" ||
    (err instanceof SyntaxError && "body" in err)
  ) {
    res.status(400).json({
      error: "Invalid JSON payload"
    });
    return;
  }

  const rawStatus = err?.statusCode ?? err?.status;
  const status =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600
      ? rawStatus
      : 500;

  if (status >= 500) {
    console.error(err);
    res.status(status).json({
      error: "Internal server error"
    });
    return;
  }

  const clientMessage =
    err?.expose === true && typeof err?.message === "string" && err.message.trim()
      ? err.message
      : "Request error";

  res.status(status).json({
    error: clientMessage
  });
};
