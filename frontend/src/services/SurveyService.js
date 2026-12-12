import authenticatedApi from "./authenticatedApi";
import BaseService from "./BaseService";

const fileNameFrom = (response, fallback) =>
  response.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ||
  fallback;

class SurveyService extends BaseService {
  async getAllSurveys(page, perpage, status, sortBy) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(
        `/survey/all?page=${page}&per_page=${perpage}&status=${status}&sort_by=${sortBy}`
      )
    );
    return response.data;
  }

  async getSurvey() {
    const surveyId = sessionStorage.getItem("surveyId");
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}`)
    );
    return response.data;
  }

  async createSurvey(data) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/create`, data)
    );
    return response.data;
  }

  async putSurvey(data, surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.put(`/survey/${surveyId}`, data)
    );
    return response.data;
  }

  async closeSurvey(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.put(`/survey/${surveyId}/close`)
    );
    return response.data;
  }

  async cloneSurvey(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/${surveyId}/clone`, {})
    );
    return response.data;
  }

  async deleteSurvey(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.delete(`/survey/${surveyId}`)
    );
    return response.data;
  }

  async allResponse(surveyId, page, per_page, complete, surveyor, confirmFilesExport) {

    const url =
      `/survey/${surveyId}/response/summary` +
      `?page=${page}&per_page=${per_page}` +
      `${complete ? `&status=${complete}` : ""}` +
      `${surveyor ? `&surveyor=${surveyor}` : ""}` +
      `${confirmFilesExport ? `&confirm_files_export=true` : ""}`;

    const response = await this.handleRequest(() => authenticatedApi.get(url));
    return response.data;
  }

  async getResponseById(responseId) {
    const response = await this.handleRequest(
      () => authenticatedApi.get(`/response/${responseId}`),
      { silent: true }
    );
    return response.data;
  }

  async getResponseWithEvents(responseId) {
    const response = await this.handleRequest(
      () => authenticatedApi.get(`/response_with_event/${responseId}`),
      { silent: true }
    );
    return response.data;
  }

  async exportResponses(
    surveyId,
    { format = "csv", from, to, dbValues = true, headers, statuses, timezone }
  ) {
    const base = `/survey/${surveyId}/response/export/${format}/${from}/${to}`;
    const tz = encodeURIComponent(timezone);

    const url =
      `${base}?db_values=${dbValues}&headers=${headers}&timezone=${tz}` +
      `&status=${statuses.join(",")}`;

    const response = await this.handleRequest(() =>
      authenticatedApi.get(url, { responseType: "blob" })
    );
    return {
      blob: response.data,
      fileName: fileNameFrom(
        response,
        `${surveyId}-responses-export.${format}`
      ),
    };
  }

  async downloadResponseFiles(surveyId, { from, to, statuses, nameBy }) {
    const url =
      `/survey/${surveyId}/response/files/download/${from}/${to}` +
      `?status=${statuses.join(",")}&name_by=${nameBy}`;
    const response = await this.handleRequest(() =>
      authenticatedApi.get(url, { responseType: "blob" })
    );
    return {
      blob: response.data,
      fileName: fileNameFrom(response, `${surveyId}.zip`),
    };
  }

  async deleteResponse(surveyId, responseId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.delete(`/survey/${surveyId}/response/${responseId}`)
    );
    return response;
  }

  async importSurvey(file, onProgress) {
    const formData = new FormData();
    formData.append("file", file);

    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/import`, formData, {
        onUploadProgress: (progressEvent) => {
          const progress = (progressEvent.loaded / progressEvent.total) * 100;
          if (onProgress) {
            onProgress(Math.round(progress));
          }
        },
        headers: {
          Accept: "application/json",
          "Content-Type": "multipart/form-data",
        },
      })
    );

    return response.data;
  }

  async exportSurvey(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}/export`, {
        responseType: "blob",
      })
    );
    const filename = fileNameFrom(response, `${surveyId}.zip`);

    // Convert the response to a Blob
    const blob = await response.data;

    // Trigger the file download
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async getAnalytics(surveyId, maxResponses = 5000) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}/response/analytics?max_responses=${maxResponses}`)
    );
    return response.data;
  }

  async getCrosstabCatalogue(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}/response/crosstab-catalogue`)
    );
    return response.data;
  }

  async computeCrosstab(surveyId, config) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/${surveyId}/response/crosstab`, config)
    );
    return response.data;
  }

  async getCalculations(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}/calculations`)
    );
    return response.data;
  }

  async testCalculations(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/${surveyId}/calculations/test`)
    );
    return response.data;
  }

  async saveCalculations(surveyId, calculations, revision) {
    const response = await this.handleRequest(() =>
      authenticatedApi.put(`/survey/${surveyId}/calculations`, {
        calculations,
        revision,
      })
    );
    return response.data;
  }

  async computeCalculations(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/${surveyId}/calculations/compute`)
    );
    return response.data;
  }

  async getJobs(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}/jobs`)
    );
    return response.data;
  }

  async cancelJob(surveyId, jobId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/${surveyId}/jobs/${jobId}/cancel`)
    );
    return response.data;
  }

  async retryJob(surveyId, kind, subjectKey) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/${surveyId}/jobs/retry`, {
        kind,
        subjectKey,
      })
    );
    return response.data;
  }

  async jobFailures(surveyId, kind, subjectKey, page, perPage) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}/jobs/failures`, {
        params: { kind, subjectKey, page, perPage },
      })
    );
    return response.data;
  }

  async listWebhooks(surveyId) {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/survey/${surveyId}/webhooks`)
    );
    return response.data;
  }

  async addWebhook(surveyId, data) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/survey/${surveyId}/webhooks`, data)
    );
    return response.data;
  }

  async deleteWebhook(surveyId, id) {
    const response = await this.handleRequest(() =>
      authenticatedApi.delete(`/survey/${surveyId}/webhooks/${id}`)
    );
    return response.data;
  }
}

export default SurveyService;
