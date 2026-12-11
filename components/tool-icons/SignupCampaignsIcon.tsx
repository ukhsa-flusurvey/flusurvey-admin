import React from "react";
import { BsMegaphone } from "react-icons/bs";
import ToolIconBase from "./ToolIconBase";

interface SignupCampaignsIconProps {
  size: "md" | "lg";
}

const SignupCampaignsIcon: React.FC<SignupCampaignsIconProps> = (props) => {
  return (
    <ToolIconBase
      size={props.size}
      icon={<BsMegaphone />}
      color="bg-gradient-to-b from-[#D93A6A] to-[#B91848] text-white"
    />
  );
};

export default SignupCampaignsIcon;
