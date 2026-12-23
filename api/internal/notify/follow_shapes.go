package notify

type WorkFollow struct {
	State WorkFollowState `json:"state"`
}

type WorkFollowState string

const (
	WorkFollowStateNone      WorkFollowState = "none"
	WorkFollowStateStopped   WorkFollowState = "stopped"
	WorkFollowStateFollowing WorkFollowState = "following"
)
