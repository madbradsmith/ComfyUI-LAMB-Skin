class LAMBWorkflowSkin:
    """
    Universal Layer 1 HTML/CSS Console Wrapper for any ComfyUI workflow.
    Auto-binds to root LoadImage, LoadAudio, ResolutionSelector, Subgraph/Prompt,
    and SaveVideo/SaveImage nodes with zero backend overhead.
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {},
            "optional": {
                "workflow_title": (
                    "STRING",
                    {"default": "Skinned Workflow", "multiline": False},
                ),
                "workflow_subtitle": (
                    "STRING",
                    {
                        "default": "Layer 1 Console · Layer 2 Manhattan PCB",
                        "multiline": False,
                    },
                ),
                "model_notes": (
                    "STRING",
                    {"default": "", "multiline": True},
                ),
            },
        }

    RETURN_TYPES = ()
    FUNCTION = "noop"
    CATEGORY = "LAMB"
    OUTPUT_NODE = False

    def noop(
        self,
        workflow_title="Skinned Workflow",
        workflow_subtitle="Layer 1 Console · Layer 2 Manhattan PCB",
        model_notes="",
    ):
        return ()
