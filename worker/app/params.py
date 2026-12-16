from pydantic import BaseModel, ConfigDict

class _ParamsModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

class TranscodeParams(_ParamsModel):
    pass

class ThumbnailParams(_ParamsModel):
    pass

PARAMS_MODELS = {
    "TRANSCODE": TranscodeParams,
    "THUMBNAIL": ThumbnailParams,
}

def validate_params(job_type, params):
    model = PARAMS_MODELS.get(job_type)
    if model is None:
        return {}
    return model(**(params or {})).model_dump()
