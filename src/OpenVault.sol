
pragma solidity >=0.7.0 <0.9.0;

contract OpenVault {
    struct Access {
        address user;
        bool granted;
    }

    mapping(address => string[]) private files;
    mapping(address => mapping(address => bool)) private permissions;
    mapping(address => Access[]) private accessRecords;

    event FileStored(address indexed owner, string url);
    event AccessGranted(address indexed owner, address indexed user);
    event AccessRevoked(address indexed owner, address indexed user);

    function storeFile(address _user, string memory url) external {
        files[_user].push(url);
        emit FileStored(_user, url);
    }

    function grantAccess(address user) external {
        permissions[msg.sender][user] = true;
        bool found = false;
        for (uint i = 0; i < accessRecords[msg.sender].length; i++) {
            if (accessRecords[msg.sender][i].user == user) {
                accessRecords[msg.sender][i].granted = true;
                found = true;
                break;
            }
        }
        if (!found) {
            accessRecords[msg.sender].push(Access(user, true));
        }
        emit AccessGranted(msg.sender, user);
    }

    function revokeAccess(address user) external {
        permissions[msg.sender][user] = false;
        for (uint i = 0; i < accessRecords[msg.sender].length; i++) {
            if (accessRecords[msg.sender][i].user == user) {
                accessRecords[msg.sender][i].granted = false;
                break;
            }
        }
        emit AccessRevoked(msg.sender, user);
    }

    function getFiles(address _user) external view returns (string[] memory) {
        require(_user == msg.sender || permissions[_user][msg.sender], "Access denied");
        return files[_user];
    }

    function listAccess() external view returns (Access[] memory) {
        return accessRecords[msg.sender];
    }
}
