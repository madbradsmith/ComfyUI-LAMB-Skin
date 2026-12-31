from .director_gate import DirectorGateAutoDuration
from .storyboard_node import DirectorGateStoryboard
from .director_deck_node import LAMBDirectorDeck
from .dailies_wall_node import LAMBDailiesWall
from .lamb_workflow_skin_node import LAMBWorkflowSkin

NODE_CLASS_MAPPINGS = {
    "DirectorGateAutoDuration": DirectorGateAutoDuration,
    "DirectorGateStoryboard": DirectorGateStoryboard,
    "LAMBDirectorDeck": LAMBDirectorDeck,
    "LAMBDailiesWall": LAMBDailiesWall,
    "LAMBWorkflowSkin": LAMBWorkflowSkin,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "DirectorGateAutoDuration": "Director Gate (Auto-Duration)",
    "DirectorGateStoryboard": "Director's Gate Storyboard Grid",
    "LAMBDirectorDeck": "LAMB Director's Deck (Layer 1 — 12-Shot Console)",
    "LAMBDailiesWall": "LAMB Dailies Output Wall (Layer 1 — Live Monitor)",
    "LAMBWorkflowSkin": "LAMB Workflow Skin (Layer 1 — Universal Console)",
}

WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
