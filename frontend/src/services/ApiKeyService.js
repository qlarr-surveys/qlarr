import BaseService from "./BaseService";
import authenticatedApi from "./authenticatedApi";

class ApiKeyService extends BaseService {
  async listKeys() {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/api-keys`)
    );
    return response.data;
  }

  async listSurveys() {
    const response = await this.handleRequest(() =>
      authenticatedApi.get(`/api-keys/surveys`)
    );
    return response.data;
  }

  /** `surveyIds` empty: every survey. */
  async createKey(name, surveyIds) {
    const response = await this.handleRequest(() =>
      authenticatedApi.post(`/api-keys`, { name, surveyIds })
    );
    return response.data;
  }

  async revokeKey(id) {
    const response = await this.handleRequest(() =>
      authenticatedApi.delete(`/api-keys/${id}`)
    );
    return response.data;
  }
}

export default ApiKeyService;
