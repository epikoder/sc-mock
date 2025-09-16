// api.ts

type Status = "success" | "failed";

export type ApiError = {
  name: string;
  message: string;
  code?: string | number;
};

type SuccessResponse<T> = {
  status: "success";
  data: T;
};

type ErrorResponse = {
  status: "failed";
  error: ApiError;
};

type ResponseBuilder<T> = {
  build(): SuccessResponse<T> | ErrorResponse;
};

class ApiResponse {
  static success<T = any>(data?: T): ResponseBuilder<T | null> {
    return {
      build() {
        return {
          status: "success",
          data: data ?? null,
        };
      },
    };
  }

  static failed(error: ApiError): ResponseBuilder<null> {
    if (!error || !error.name || !error.message) {
      throw new Error(
        "ApiResponse.error requires a valid error object with name, message, and code.",
      );
    }

    return {
      build() {
        return {
          status: "failed",
          error,
        };
      },
    };
  }
}

export { ApiResponse };
